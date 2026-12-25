import { Hono, type Context } from 'hono';
import { authenticate, AuthError, type AuthEnv } from './auth';
import { MeteredDb } from './db';
import { findAccount, forgetIdentities } from './identity';
import { forgetGrant, passGate } from './accessGate';
import { grantView, LIVE, sameRequest, STATES, validateGrant, validateRevoke, type GrantRow, type NewGrant } from './access';
import { entitlementOf } from './entitlement';
import { ROWS_PER_INSERT, validateEvents, type StoredEvent } from './analytics';
import { KINDS, REPORTS_PER_DAY, STATUSES, toOwnReport, toReport, validateFeedback, validateTriage, type ReportRow } from './feedback';
import { healthSummary } from './health';
import { summarize, type SummaryEvent } from './summarize';
import { readJson } from './readJson';
import { SCHEMAS, validateRecord } from './schemas';
import { API_CSP, SECURITY_HEADERS } from './securityHeaders';
import { analyticsAllowed, noteDailyLimitRefusal, recordUsage, retryAfterSeconds, usageState, type UsageEnv } from './usage';
import { d1Refusal, OVERLOADED_RETRY_SECONDS } from './d1Errors';
import { ANALYTICS_COLUMNS, toSummaryEvent, type AnalyticsRow } from './analyticsQuery';
import { exportBody } from './exportStream';
import { markDeleted, sweepDeleted } from './deleted';
import { pruneAnalytics, type RetentionEnv } from './retention';
import { errorLogLine } from './errorLog';

type Env = AuthEnv &
  UsageEnv &
  RetentionEnv & {
    DB: D1Database;
    CORS_ORIGINS?: string;
    MAX_RECORDS_PER_USER?: string;
    /** Who holds the personal data. Passed with `--var` at deploy from a private file; never committed. */
    HOLDER_NAME?: string;
    /** Sign-in subjects of the people who may open the admin console, comma-separated. Set at deploy; never committed. */
    ADMIN_SUBJECTS?: string;
  };
type Vars = { userId: string; subject: string; email: string | undefined; db: MeteredDb };

const MAX_PULL = 200;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const HEALTH_PATH = '/api/v1/health';
const signupOpen = (env: Env): boolean => Boolean(env.HOLDER_NAME?.trim());
/** Whether the person signed in is one of the sign-in subjects named in ADMIN_SUBJECTS. */
const isAdmin = (env: Env, subject: string) => (env.ADMIN_SUBJECTS ?? '').split(',').map((s) => s.trim()).filter(Boolean).includes(subject);
const allowedOrigins = (env: Env): string[] => (env.CORS_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);

const app = new Hono<{ Bindings: Env; Variables: Vars }>();

app.use('*', async (c, next) => {
  const db = new MeteredDb(c.env.DB);
  c.set('db', db);
  await next();
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) c.header(name, value);
  c.header('Content-Security-Policy', API_CSP);
  c.header('Cache-Control', 'no-store');
  const origin = c.req.header('Origin');
  if (origin && allowedOrigins(c.env).includes(origin)) {
    c.header('Access-Control-Allow-Origin', origin);
    c.header('Vary', 'Origin');
  }
  try {
    recordUsage(c.env, (p) => c.executionCtx.waitUntil(p), db);
  } catch {
    // Metering must never fail a request.
  }
});

app.options('*', (c) => {
  c.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  c.header('Access-Control-Allow-Headers', 'Authorization,Content-Type');
  c.header('Access-Control-Max-Age', '86400');
  return c.body(null, 204);
});

const HEALTH_PROBE = `SELECT (SELECT 1 FROM records LIMIT 1) AS r, (SELECT 1 FROM identities LIMIT 1) AS i,
  (SELECT 1 FROM analytics_events LIMIT 1) AS a, (SELECT 1 FROM feedback_reports LIMIT 1) AS f`;

const SYNC_PAUSED = {
  error: { code: 'SYNC_PAUSED', message: 'Sync is paused for a while to stay inside the free daily limit. Your changes are saved on this device and will sync later.' },
};
/** The one "come back later" answer, whether the meter or D1 itself said the day's allowance is spent. */
const syncPaused = (c: Context<{ Bindings: Env; Variables: Vars }>) => {
  c.header('Retry-After', String(retryAfterSeconds()));
  c.header('Gylio-Usage', 'shed');
  return c.json(SYNC_PAUSED, 503);
};

/**
 * Touches the real tables, not just the binding, so a missing migration reads as not ready. One statement, so a
 * probe costs one round trip; a missing table fails the whole statement at prepare time. D1 refusing for the daily
 * limit is a reachable database with no allowance left, not a missing one.
 */
const probeDatabase = async (db: MeteredDb): Promise<'ready' | 'refused' | 'missing'> => {
  try {
    await db.first(HEALTH_PROBE);
    return 'ready';
  } catch (error) {
    if (d1Refusal(error) !== 'daily-limit') return 'missing';
    noteDailyLimitRefusal();
    return 'refused';
  }
};

/** Booleans and the allowed origin only: no versions, keys or counts. */
app.get(HEALTH_PATH, async (c) => {
  const db = c.get('db');
  const probe = await probeDatabase(db);
  const databaseReady = probe !== 'missing';
  const usageOk = probe === 'ready' && (await usageState(c.env, db)) !== 'shed';
  const authConfigured = Boolean(c.env.CLERK_ISSUER);
  const ok = databaseReady && authConfigured && usageOk;
  return c.json(
    { ok, worker: true, database: databaseReady, auth: authConfigured, usageOk, signupOpen: signupOpen(c.env), origin: (c.env.CORS_ORIGINS ?? '').split(',')[0]?.trim() ?? '' },
    ok ? 200 : 503,
  );
});

/**
 * Near a free-tier limit the Worker sheds sync with a clear 503 and Retry-After. The app keeps working
 * offline and retries later, so nothing is lost and nothing is hidden. Export and erasure stay open,
 * because a person's right to their data must not depend on our traffic.
 */
app.use('/api/*', async (c, next) => {
  if (c.req.path === HEALTH_PATH || c.req.path === '/api/me' || c.req.path.startsWith('/api/me/')) return next();
  const state = await usageState(c.env, c.get('db'));
  if (state === 'shed') return syncPaused(c);
  if (state === 'warn') c.header('Gylio-Usage', 'warn');
  return next();
});

const analyticsRow = (event: StoredEvent) => [event.eventId, event.name, event.sessionId, event.signedIn ? 1 : 0, JSON.stringify(event.props), event.receivedAt];

/**
 * Analytics from the app, from visitors and signed-in people alike: the events carry no identity, so no sign-in is
 * asked for. Only the app's own address may send them, and only while today's free allowance is mostly unused
 * (analyticsAllowed). When refused, the app keeps the events queued and sends them later.
 */
app.post('/api/analytics/events', async (c) => {
  if (!allowedOrigins(c.env).includes(c.req.header('Origin') ?? '')) {
    return c.json({ error: { code: 'FORBIDDEN', message: 'Analytics are accepted from the app only' } }, 403);
  }
  const db = c.get('db');
  if (!(await analyticsAllowed(c.env, db))) {
    c.header('Retry-After', String(retryAfterSeconds()));
    return c.json({ error: { code: 'ANALYTICS_PAUSED', message: 'Analytics are paused until the daily allowance resets' } }, 503);
  }
  const body = await readJson(c.req.raw);
  const checked = body ? validateEvents(body, Date.now()) : { error: 'Body must be a JSON object under 64 KB' };
  if ('error' in checked) return c.json({ error: { code: 'VALIDATION_ERROR', message: checked.error } }, 400);
  const statements: D1PreparedStatement[] = [];
  for (let start = 0; start < checked.events.length; start += ROWS_PER_INSERT) {
    const chunk = checked.events.slice(start, start + ROWS_PER_INSERT);
    statements.push(
      db.prepare(
        `INSERT OR IGNORE INTO analytics_events (eventId, name, sessionId, signedIn, props, receivedAt) VALUES ${chunk.map(() => '(?, ?, ?, ?, ?, ?)').join(', ')}`,
        ...chunk.flatMap(analyticsRow),
      ),
    );
  }
  if (statements.length) await db.batch(statements);
  return c.json({ accepted: checked.events.length }, 202);
});

app.use('/api/*', async (c, next) => {
  if (c.req.path === HEALTH_PATH) return next();
  const identity = await authenticate(c.env, c.req.header('Authorization'));
  // Erasing your own data must not depend on being allowed to keep using the service: someone whose access ended,
  // or who never had an account, can still ask, and asking creates nothing.
  const erasingSelf = c.req.method === 'DELETE' && c.req.path === '/api/me';
  // Sign-up stays closed until the data holder is named in the deploy (and the privacy page names them).
  // People who already have an account keep working; admins and people an admin granted access get in (accessGate.ts).
  const account = erasingSelf
    ? await findAccount(c.get('db'), identity)
    : await passGate(c.get('db'), identity, { signupOpen: signupOpen(c.env), isAdmin: isAdmin(c.env, identity.subject) });
  if (!account) return c.body(null, 204);
  const { userId } = account;
  c.set('userId', userId);
  c.set('subject', identity.subject);
  c.set('email', identity.email);
  return next();
});

const DAY_MS = 24 * 60 * 60 * 1000;
const REPORT_COLUMNS = 'id, userId, kind, title, description, severity, stepsToReproduce, expected, actual, route, context, status, adminNote, createdAt, updatedAt';

/** A bug report, idea or question from the person signed in. */
app.post('/api/feedback', async (c) => {
  const body = await readJson(c.req.raw);
  const checked = body ? validateFeedback(body) : { errors: [{ field: 'body', message: 'Body must be a JSON object under 64 KB' }] };
  if ('errors' in checked) return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid report', details: checked.errors } }, 400);
  const db = c.get('db');
  const userId = c.get('userId');
  const now = Date.now();
  const recent = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM feedback_reports WHERE userId = ? AND createdAt > ?', userId, now - DAY_MS);
  if ((recent?.n ?? 0) >= REPORTS_PER_DAY) {
    return c.json({ error: { code: 'RATE_LIMITED', message: `At most ${REPORTS_PER_DAY} reports a day` } }, 429);
  }
  const report = checked.value;
  const id = crypto.randomUUID();
  const row = await db.first<ReportRow>(
    `INSERT INTO feedback_reports (id, userId, kind, title, description, severity, stepsToReproduce, expected, actual, route, context, status, adminNote, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', NULL, ?, ?) RETURNING ${REPORT_COLUMNS}`,
    id, userId, report.kind, report.title, report.description, report.severity, report.stepsToReproduce, report.expected, report.actual, report.route,
    JSON.stringify(report.context), now, now,
  );
  return c.json(toOwnReport(row!), 201);
});

/** The person's own reports with their triage status, so testers see progress. */
app.get('/api/feedback/mine', async (c) => {
  const rows = await c.get('db').all<ReportRow>(
    `SELECT ${REPORT_COLUMNS} FROM feedback_reports WHERE userId = ? ORDER BY createdAt DESC LIMIT 100`,
    c.get('userId'),
  );
  return c.json({ reports: rows.map(toOwnReport) });
});

/** Whether to offer the admin console to the person signed in. Says nothing about anyone else. */
app.get('/api/me/admin', (c) => c.json({ admin: isAdmin(c.env, c.get('subject')) }));

/** Whether the person signed in has Pro, and until when: an admin, or a live grant that gives Pro (entitlement.ts). */
app.get('/api/me/entitlement', async (c) => {
  const subject = c.get('subject');
  const email = c.get('email');
  return c.json(await entitlementOf(c.get('db'), { subject, ...(email ? { email } : {}) }, isAdmin(c.env, subject)));
});

/** The admin console: only for admins. Everyone else is told no, the same way. */
app.use('/api/admin/*', async (c, next) => {
  if (!isAdmin(c.env, c.get('subject'))) return c.json({ error: { code: 'FORBIDDEN', message: 'Admins only' } }, 403);
  return next();
});

const GRANT_COLUMNS = 'id, target, emailHint, role, note, createdAt, createdBy, expiresAt, revokedAt, revokedBy, revokeReason, pro, requestId';
const STATE_SQL: Record<string, string> = {
  active: `WHERE ${LIVE}`,
  expired: 'WHERE revokedAt IS NULL AND expiresAt IS NOT NULL AND expiresAt <= ?',
  revoked: 'WHERE revokedAt IS NOT NULL',
  all: '',
};

/** Access grants, newest first, with how many accounts each one let in. */
app.get('/api/admin/access', async (c) => {
  const asked = c.req.query('state') ?? 'active';
  const state = (STATES as readonly string[]).includes(asked) ? asked : 'active';
  const now = Date.now();
  const where = STATE_SQL[state];
  const rows = await c.get('db').all<GrantRow & { accounts: number }>(
    `SELECT ${GRANT_COLUMNS}, (SELECT COUNT(*) FROM identities i WHERE i.grantId = g.id) AS accounts FROM access_grants g ${where} ORDER BY createdAt DESC LIMIT 500`,
    ...(where.includes('?') ? [now] : []),
  );
  return c.json({ state, grants: rows.map((row) => grantView(row, now, row.accounts)) });
});

const auditStatement = (c: Context<{ Bindings: Env; Variables: Vars }>, action: string, target: string, detail: Record<string, unknown>) =>
  c.get('db').prepare(
    'INSERT INTO admin_audit (id, at, actor, action, target, detail) VALUES (?, ?, ?, ?, ?, ?)',
    crypto.randomUUID(), Date.now(), c.get('subject'), action, target, JSON.stringify(detail),
  );

/** An earlier grant this admin made with the same requestId, if any (PyArcana's UNIQUE(issued_by, request_id)). */
const replayOf = (c: Context<{ Bindings: Env; Variables: Vars }>, requestId: string | null) =>
  requestId === null
    ? Promise.resolve(null)
    : c.get('db').first<GrantRow>(`SELECT ${GRANT_COLUMNS} FROM access_grants WHERE createdBy = ? AND requestId = ?`, c.get('subject'), requestId);

/** A replayed request answers with the grant it made (200); a reused key on a different request is refused (409). */
const replayAnswer = (c: Context<{ Bindings: Env; Variables: Vars }>, row: GrantRow, grant: NewGrant, now: number) =>
  sameRequest(row, grant, now)
    ? c.json({ ...grantView(row, now), deduplicated: true }, 200)
    : c.json({ error: { code: 'IDEMPOTENCY_MISMATCH', message: 'That requestId was already used for a different grant' } }, 409);

/**
 * Lets one email address or sign-in id create an account while sign-up is closed, and with pro, gives Pro while it
 * lasts. The grant and its audit row land in one batch, so the audit row exists exactly when this call made the grant.
 */
app.post('/api/admin/access', async (c) => {
  const body = await readJson(c.req.raw);
  const now = Date.now();
  const checked = body ? await validateGrant(body, now) : { error: 'Body must be a JSON object under 64 KB' };
  if ('error' in checked) return c.json({ error: { code: 'VALIDATION_ERROR', message: checked.error } }, 400);
  const grant = checked.value;
  const earlier = await replayOf(c, grant.requestId);
  if (earlier) return replayAnswer(c, earlier, grant, now);
  const id = crypto.randomUUID();
  const db = c.get('db');
  try {
    await db.batch([
      db.prepare(
        `INSERT INTO access_grants (${GRANT_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)`,
        id, grant.target, grant.emailHint, grant.role, grant.note, now, c.get('subject'), grant.expiresAt, grant.pro ? 1 : 0, grant.requestId,
      ),
      auditStatement(c, 'access.grant', id, { role: grant.role, kind: grant.emailHint ? 'email' : 'subject', expiresAt: grant.expiresAt, pro: grant.pro }),
    ]);
  } catch (error) {
    // Two sends of the same request at once: the second hits the unique index, and answers like a replay.
    const raced = await replayOf(c, grant.requestId);
    if (raced) return replayAnswer(c, raced, grant, now);
    throw error;
  }
  const row = await db.first<GrantRow>(`SELECT ${GRANT_COLUMNS} FROM access_grants WHERE id = ?`, id);
  return c.json(grantView(row!, now), 201);
});

/** Ends a grant. While sign-up is closed, the accounts it let in stop working within a minute; their data stays. */
app.post('/api/admin/access/:id/revoke', async (c) => {
  const body = await readJson(c.req.raw);
  const checked = body ? validateRevoke(body) : { error: 'Body must be a JSON object under 64 KB' };
  if ('error' in checked) return c.json({ error: { code: 'VALIDATION_ERROR', message: checked.error } }, 400);
  const id = c.req.param('id');
  const db = c.get('db');
  const before = await db.first<GrantRow>(`SELECT ${GRANT_COLUMNS} FROM access_grants WHERE id = ?`, id);
  if (!before) return c.json({ error: { code: 'NOT_FOUND', message: 'Grant not found' } }, 404);
  if (before.revokedAt !== null) return c.json({ error: { code: 'ALREADY_REVOKED', message: 'That grant was already revoked' } }, 409);
  const now = Date.now();
  await db.batch([
    db.prepare('UPDATE access_grants SET revokedAt = ?, revokedBy = ?, revokeReason = ? WHERE id = ? AND revokedAt IS NULL', now, c.get('subject'), checked.value, id),
    auditStatement(c, 'access.revoke', id, { reason: checked.value, pro: before.pro === 1 }),
  ]);
  forgetGrant(id);
  const row = { ...before, revokedAt: now, revokedBy: c.get('subject'), revokeReason: checked.value };
  return c.json(grantView(row, now));
});

const ANALYTICS_DAYS = [1, 7, 30, 90];
const MAX_SUMMARY_EVENTS = 50_000;
const ANALYTICS_PAGE = 5_000;

const analyticsWindow = async (c: Context<{ Bindings: Env; Variables: Vars }>) => {
  const asked = Number(c.req.query('days'));
  const days = ANALYTICS_DAYS.includes(asked) ? asked : 30;
  const to = Date.now();
  const from = to - days * DAY_MS;
  // Only the properties the summaries read come back (see analyticsQuery.ts), a page at a time, so no single result
  // nears D1's 50 MB limit and the Worker keeps small objects only, however large the stored props are.
  const events: SummaryEvent[] = [];
  let cursor: { receivedAt: number; eventId: string } = { receivedAt: from, eventId: '' };
  while (events.length < MAX_SUMMARY_EVENTS) {
    const limit = Math.min(ANALYTICS_PAGE, MAX_SUMMARY_EVENTS - events.length);
    const rows = await c.get('db').all<AnalyticsRow>(
      `SELECT ${ANALYTICS_COLUMNS} FROM analytics_events WHERE (receivedAt, eventId) > (?, ?) AND receivedAt <= ? ORDER BY receivedAt, eventId LIMIT ?`,
      cursor.receivedAt, cursor.eventId, to, limit,
    );
    for (const row of rows) events.push(toSummaryEvent(row));
    if (rows.length < limit) break;
    const last = rows[rows.length - 1];
    cursor = { receivedAt: last.receivedAt, eventId: last.eventId };
  }
  return { days, from, to, events, truncated: events.length >= MAX_SUMMARY_EVENTS };
};

/** The analytics dashboard for the last 1, 7, 30 or 90 days. Reads at most 50,000 events (a 1% of the daily read allowance). */
app.get('/api/admin/analytics', async (c) => {
  const { days, from, to, events, truncated } = await analyticsWindow(c);
  return c.json({ days, truncated, ...summarize(events, { from, to }) });
});

/** Web vitals and errors from real devices over the same window. */
app.get('/api/admin/health', async (c) => {
  const { days, events, truncated } = await analyticsWindow(c);
  return c.json({ days, truncated, ...healthSummary(events) });
});

/** Every report, newest first, optionally by status or kind. */
app.get('/api/admin/feedback', async (c) => {
  const status = c.req.query('status');
  const kind = c.req.query('kind');
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (status && (STATUSES as readonly string[]).includes(status)) {
    clauses.push('status = ?');
    params.push(status);
  }
  if (kind && (KINDS as readonly string[]).includes(kind)) {
    clauses.push('kind = ?');
    params.push(kind);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await c.get('db').all<ReportRow>(`SELECT ${REPORT_COLUMNS} FROM feedback_reports ${where} ORDER BY createdAt DESC LIMIT 500`, ...params);
  return c.json({ reports: rows.map((row) => toReport(row, { withOwner: true })) });
});

/** An admin sets a report's status, severity or note. */
app.patch('/api/admin/feedback/:id', async (c) => {
  const body = await readJson(c.req.raw);
  const checked = body ? validateTriage(body) : { errors: [{ field: 'body', message: 'Body must be a JSON object under 64 KB' }] };
  if ('errors' in checked) return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid update', details: checked.errors } }, 400);
  const fields = Object.keys(checked.value) as (keyof typeof checked.value)[];
  const row = await c.get('db').first<ReportRow>(
    `UPDATE feedback_reports SET ${fields.map((field) => `${field} = ?`).join(', ')}, updatedAt = ? WHERE id = ? RETURNING ${REPORT_COLUMNS}`,
    ...fields.map((field) => checked.value[field] ?? null), Date.now(), c.req.param('id'),
  );
  return row ? c.json(toReport(row, { withOwner: true })) : c.json({ error: { code: 'NOT_FOUND', message: 'Report not found' } }, 404);
});

type Row = { id: string; entity: string; data: string; updatedAt: number; editedAt: number | null; deleted: number; version: number; seq: number };
const COLUMNS = 'entity, id, data, updatedAt, editedAt, deleted, version, seq';
const toRecord = (row: Row) => ({
  entity: row.entity,
  id: row.id,
  updatedAt: row.updatedAt,
  // When the person made the edit (old rows: when it arrived). Conflicts compare this, never the arrival time.
  editedAt: row.editedAt ?? row.updatedAt,
  version: row.version,
  seq: row.seq,
  deleted: row.deleted === 1,
  ...(row.deleted === 1 ? {} : { data: JSON.parse(row.data) }),
});

/** Changes since a cursor. Seeks the (userId, seq) index and reads only changed rows, so an idle device costs almost nothing. */
app.get('/api/sync/pull', async (c) => {
  const since = Number(c.req.query('since') ?? 0);
  const limit = Math.min(MAX_PULL, Number(c.req.query('limit') ?? MAX_PULL));
  if (!Number.isFinite(since) || since < 0 || !Number.isInteger(limit) || limit < 1) return c.json({ error: { code: 'VALIDATION_ERROR', message: 'since must be >= 0 and limit a whole number >= 1' } }, 400);
  const results = await c.get('db').all<Row>(
    `SELECT ${COLUMNS} FROM records WHERE userId = ? AND seq > ? ORDER BY seq ASC LIMIT ?`,
    c.get('userId'),
    since,
    limit + 1,
  );
  const hasMore = results.length > limit;
  const page = results.slice(0, limit);
  return c.json({ records: page.map(toRecord), cursor: page.at(-1)?.seq ?? since, hasMore });
});

const EXPORT_PAGE = 100;

/**
 * Everything stored for the signed-in person, as JSON they can keep (data portability). Records are read a page at a
 * time, and the next page only when the download asks for more (see exportStream.ts): a person may hold
 * MAX_RECORDS_PER_USER records of up to 64 KB each, which in one query could pass D1's 50 MB result limit and the
 * Worker's memory. Pages follow the primary key (entity, id), which an edit never changes, so a record edited on
 * another device during the download is exported once, never twice. The stream's reads are metered when it ends.
 */
app.get('/api/me/export', async (c) => {
  const userId = c.get('userId');
  const db = c.get('db');
  // The reports they wrote, as they wrote them; an admin's note on a report is not theirs. At most a few a day.
  const reports = await db.all<ReportRow>(`SELECT ${REPORT_COLUMNS} FROM feedback_reports WHERE userId = ? ORDER BY createdAt`, userId);
  const first = await exportPage(db, userId, null);
  const env = c.env;
  const waitUntil = (p: Promise<unknown>) => c.executionCtx.waitUntil(p);
  // Pages after the first are read after this handler returns, past the request's own metering, so they get a meter of their own.
  const rest = new MeteredDb(env.DB);
  const body = exportBody<Row>({
    head: `{"exportedAt":${Date.now()},"records":[`,
    first,
    pageSize: EXPORT_PAGE,
    next: (last) => exportPage(rest, userId, last),
    encode: (row) => JSON.stringify(toRecord(row)),
    tail: () => `],"reports":${JSON.stringify(reports.map((row) => ({ ...toReport(row), adminNote: undefined })))}}`,
    onEnd: () => {
      try {
        recordUsage(env, waitUntil, { reads: rest.reads, writes: rest.writes }, false);
      } catch {
        // Metering must never fail a request.
      }
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="gylio-export.json"' } });
});

const exportPage = (db: MeteredDb, userId: string, after: Pick<Row, 'entity' | 'id'> | null) =>
  after
    ? db.all<Row>(`SELECT ${COLUMNS} FROM records WHERE userId = ? AND deleted = 0 AND (entity, id) > (?, ?) ORDER BY entity, id LIMIT ?`, userId, after.entity, after.id, EXPORT_PAGE)
    : db.all<Row>(`SELECT ${COLUMNS} FROM records WHERE userId = ? AND deleted = 0 ORDER BY entity, id LIMIT ?`, userId, EXPORT_PAGE);

/** Erases every row for the signed-in person, tombstones, counters, sign-in mapping and reports included (right to erasure). */
app.delete('/api/me', async (c) => {
  const userId = c.get('userId');
  await c.get('db').batch([
    c.get('db').prepare('DELETE FROM records WHERE userId = ?', userId),
    c.get('db').prepare('DELETE FROM user_seq WHERE userId = ?', userId),
    c.get('db').prepare('DELETE FROM identities WHERE userId = ?', userId),
    c.get('db').prepare('DELETE FROM feedback_reports WHERE userId = ?', userId),
    await markDeleted(c.get('db'), { provider: 'clerk', subject: c.get('subject') }, userId),
  ]);
  forgetIdentities(userId);
  return c.body(null, 204);
});

const entityOr404 = (name: string) => (Object.hasOwn(SCHEMAS, name) ? name : null); // own keys only: `constructor` is not an entity

app.get('/api/:entity/:id', async (c) => {
  const entity = entityOr404(c.req.param('entity'));
  if (!entity) return c.json({ error: { code: 'NOT_FOUND', message: 'Unknown resource' } }, 404);
  const row = await c.get('db').first<Row>(
    `SELECT ${COLUMNS} FROM records WHERE userId = ? AND entity = ? AND id = ? AND deleted = 0`,
    c.get('userId'),
    entity,
    c.req.param('id'),
  );
  return row ? c.json(toRecord(row)) : c.json({ error: { code: 'NOT_FOUND', message: 'Record not found' } }, 404);
});

const TOMBSTONE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const BUMP_SEQ = 'INSERT INTO user_seq (userId, seq, rows) VALUES (?, 1, 0) ON CONFLICT (userId) DO UPDATE SET seq = seq + 1';
const NEXT_SEQ = '(SELECT seq FROM user_seq WHERE userId = ?)';
// changes() is the row count of the statement just before, so the stored-record counter follows the table in the same transaction.
const ADD_CHANGES = 'UPDATE user_seq SET rows = rows + changes() WHERE userId = ? AND changes() > 0';
const SUBTRACT_CHANGES = 'UPDATE user_seq SET rows = rows - changes() WHERE userId = ? AND changes() > 0';

const currentRow = (db: MeteredDb, userId: string, entity: string, id: string) =>
  db.first<Row>(`SELECT ${COLUMNS} FROM records WHERE userId = ? AND entity = ? AND id = ?`, userId, entity, id);

const storedCount = async (db: MeteredDb, userId: string): Promise<number> =>
  (await db.first<{ rows: number }>('SELECT rows FROM user_seq WHERE userId = ?', userId))?.rows ?? 0;

/** True when a new record may be stored. At the cap, expired tombstones are purged first to make room. */
const hasRoom = async (db: MeteredDb, userId: string, cap: number, now: number): Promise<boolean> => {
  if ((await storedCount(db, userId)) < cap) return true;
  await db.batch([
    db.prepare('DELETE FROM records WHERE userId = ? AND deleted = 1 AND updatedAt < ?', userId, now - TOMBSTONE_RETENTION_MS),
    db.prepare(SUBTRACT_CHANGES, userId),
  ]);
  return (await storedCount(db, userId)) < cap;
};

const conflict = (c: Context<{ Bindings: Env; Variables: Vars }>, current: Row | null) =>
  c.json({ error: { code: 'CONFLICT', message: 'Server copy changed since your version' }, current: current ? toRecord(current) : null }, 409);

/** A concurrent creator may win even when the quota is now full. Preserve retry idempotency. */
const resolveCreateRace = async (
  c: Context<{ Bindings: Env; Variables: Vars }>, userId: string, entity: string, id: string, json: string,
) => {
  const latest = await currentRow(c.get('db'), userId, entity, id);
  if (latest) {
    if (!latest.deleted && latest.data === json) return c.json(toRecord(latest), 200);
    return conflict(c, latest);
  }
  return c.json({ error: { code: 'QUOTA_EXCEEDED', message: 'Record limit reached' } }, 413);
};

/**
 * Versioned upsert keyed by a client-chosen id, so a retried offline write never duplicates.
 * The body names the `baseVersion` the device last saw (0 or absent for a new record). The version
 * check is part of the write itself, so two devices racing from the same base cannot both win:
 * the loser gets 409 with the current record (a tombstone included) and the app decides.
 */
app.put('/api/:entity/:id', async (c) => {
  const entity = entityOr404(c.req.param('entity'));
  const id = c.req.param('id');
  if (!entity) return c.json({ error: { code: 'NOT_FOUND', message: 'Unknown resource' } }, 404);
  if (!ID_PATTERN.test(id)) return c.json({ error: { code: 'VALIDATION_ERROR', message: 'id must be 1-64 letters, digits, - or _' } }, 400);
  const body = await readJson(c.req.raw);
  if (!body) return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Body must be a JSON object under 64 KB' } }, 400);
  const baseVersion = body.baseVersion === undefined ? 0 : body.baseVersion;
  if (!Number.isInteger(baseVersion) || (baseVersion as number) < 0) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'baseVersion must be a whole number >= 0' } }, 400);
  }
  const { data, errors } = validateRecord(SCHEMAS[entity], body);
  if (errors.length) return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid record', details: errors } }, 400);

  const userId = c.get('userId');
  const db = c.get('db');
  const now = Date.now();
  const editedAt = editTime(body.editedAt, now);
  const hasEditTime = readEditTime(body.editedAt) !== null;
  const json = JSON.stringify(data);

  // Read first: a retry, a no-op edit or a stale write is answered with no write at all. Writes are the
  // scarcest free-tier allowance (100,000 rows a day against 5,000,000 reads), so one cheap read is worth it.
  const current = await currentRow(db, userId, entity, id);
  if (current) {
    // An exact retry of a write that already landed (response lost, device retried) is a success, not a conflict.
    // A retry carries the edit time the first attempt did, so it is not newer than what is stored. The same content
    // edited again later is a real edit even though the data is equal: its time must be stored, or an older edit
    // that arrives afterwards would win (A at 1, B at 2, A at 3, arriving 1, 3, 2). Apps that send no edit time are
    // treated as before.
    const newerEdit = hasEditTime && editedAt > (current.editedAt ?? current.updatedAt);
    if (current.deleted === 0 && current.data === json && !newerEdit) return c.json(toRecord(current), 200);
    if (current.version !== baseVersion) return conflict(c, current);
  } else if (baseVersion !== 0) {
    return conflict(c, null);
  }
  const cap = Number(c.env.MAX_RECORDS_PER_USER ?? 5000);
  if (!current && !(await hasRoom(db, userId, cap, now))) {
    return resolveCreateRace(c, userId, entity, id, json);
  }

  const write = current
    ? db.prepare(
        `UPDATE records SET data = ?, updatedAt = ?, editedAt = ?, deleted = 0, version = version + 1, seq = ${NEXT_SEQ}
         WHERE userId = ? AND entity = ? AND id = ? AND version = ? RETURNING ${COLUMNS}`,
        json, now, editedAt, userId, userId, entity, id, baseVersion,
      )
    : db.prepare(
        // The preflight count can be stale when two requests race. Enforce the cap inside the insert.
        `INSERT INTO records (userId, entity, id, data, updatedAt, editedAt, deleted, version, seq)
         SELECT ?, ?, ?, ?, ?, ?, 0, 1, ${NEXT_SEQ}
         WHERE (SELECT rows FROM user_seq WHERE userId = ?) < ?
         ON CONFLICT (userId, entity, id) DO NOTHING RETURNING ${COLUMNS}`,
        userId, entity, id, json, now, editedAt, userId, userId, cap,
      );
  // One batch is one transaction: the sequence bump, the guarded write and the counter succeed or fail together.
  // The guard in the write itself still decides a true race between two devices.
  const statements = [db.prepare(BUMP_SEQ, userId), write];
  if (!current) statements.push(db.prepare(ADD_CHANGES, userId));
  const [, result] = await db.batch(statements);
  const saved = (result.results as Row[])[0];
  if (!saved) {
    if (!current) return resolveCreateRace(c, userId, entity, id, json);
    const latest = await currentRow(db, userId, entity, id);
    if (latest && !latest.deleted && latest.data === json) return c.json(toRecord(latest), 200);
    return conflict(c, latest);
  }
  return c.json(toRecord(saved), current ? 200 : 201);
});

/**
 * The device's own time for an edit, read from the request. It is the device's clock, so it is only trusted this far:
 * never later than the moment the Worker received it (a fast clock cannot win every conflict from the future), and an
 * unreadable or missing value means "just now", which is what older apps' edits are treated as.
 */
const readEditTime = (raw: unknown): number | null => {
  const value = typeof raw === 'string' && /^\d{1,15}$/.test(raw) ? Number(raw) : raw;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
};
export const editTime = (raw: unknown, now: number): number => Math.min(readEditTime(raw) ?? now, now);

/** Old cached clients may omit a version; new clients always send one. */
const parseDeleteVersion = (raw: string | undefined): number | undefined | null => {
  if (raw === undefined) return undefined;
  if (!/^\d+$/.test(raw)) return null;
  const version = Number(raw);
  return Number.isSafeInteger(version) ? version : null;
};

app.delete('/api/:entity/:id', async (c) => {
  const entity = entityOr404(c.req.param('entity'));
  const id = c.req.param('id');
  if (!entity) return c.json({ error: { code: 'NOT_FOUND', message: 'Unknown resource' } }, 404);
  if (!ID_PATTERN.test(id)) return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid record id' } }, 400);
  const base = parseDeleteVersion(c.req.query('baseVersion'));
  if (base === null) return c.json({ error: { code: 'VALIDATION_ERROR', message: 'baseVersion must be a whole number >= 0' } }, 400);
  const userId = c.get('userId');
  const db = c.get('db');
  const now = Date.now();
  const current = await currentRow(db, userId, entity, id);
  // Repeated deletes of a tombstone or missing record do not consume a write.
  if (!current || current.deleted) return c.body(null, 204);
  if (base !== undefined && base !== current.version) return conflict(c, current);
  const [, result] = await db.batch([
    db.prepare(BUMP_SEQ, userId),
    db.prepare(
      `UPDATE records SET deleted = 1, data = '{}', updatedAt = ?, editedAt = ?, version = version + 1, seq = ${NEXT_SEQ}
       WHERE userId = ? AND entity = ? AND id = ? AND deleted = 0 AND version = ? RETURNING ${COLUMNS}`,
      now, editTime(c.req.query('editedAt'), now), userId, userId, entity, id, current.version,
    ),
  ]);
  if ((result.results as Row[]).length > 0) return c.body(null, 204);
  const latest = await currentRow(db, userId, entity, id);
  return latest && !latest.deleted ? conflict(c, latest) : c.body(null, 204);
});

app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }, 404));
app.onError((error, c) => {
  if (error instanceof AuthError) return c.json({ error: { code: error.code, message: error.message } }, error.status as 401 | 403 | 503);
  const refusal = d1Refusal(error);
  if (refusal === 'daily-limit') {
    noteDailyLimitRefusal();
    return syncPaused(c);
  }
  if (refusal === 'overloaded') {
    c.header('Retry-After', String(OVERLOADED_RETRY_SECONDS));
    return c.json({ error: { code: 'DATABASE_BUSY', message: 'The database is busy. Your changes are saved on this device and will sync shortly.' } }, 503);
  }
  console.error(errorLogLine(error, { method: c.req.method, route: c.req.routePath, ray: c.req.header('cf-ray') }));
  return c.json({ error: { code: 'INTERNAL', message: 'Internal server error' } }, 500);
});

export default {
  fetch: app.fetch,
  /** Daily: drops analytics events older than the retention window (wrangler.jsonc triggers.crons). */
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    const db = new MeteredDb(env.DB);
    try {
      await sweepDeleted(db);
      await pruneAnalytics(env, db);
    } finally {
      recordUsage(env, (p) => ctx.waitUntil(p), { reads: db.reads, writes: db.writes }, false);
    }
  },
} satisfies ExportedHandler<Env>;
