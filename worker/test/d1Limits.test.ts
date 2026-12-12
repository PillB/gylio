import { createExecutionContext, createScheduledController, SELF, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import * as fc from 'fast-check';
import { importJWK, SignJWT } from 'jose';
import { afterEach, describe, expect, it } from 'vitest';
import worker from '../src/index';
import { healthSummary } from '../src/health';
import { MeteredDb } from '../src/db';
import { MAX_WRITES_PER_RUN, pruneAnalytics, WRITES_PER_ROW } from '../src/retention';
import { summarize, type SummaryEvent } from '../src/summarize';
import { resetUsageForTests } from '../src/usage';

type TestEnv = { TEST_PRIVATE_JWK: string; DB: D1Database } & Record<string, unknown>;
const e = env as unknown as TestEnv;
const DAY_MS = 24 * 60 * 60 * 1000;

const token = async (sub: string) =>
  new SignJWT({ azp: 'https://app.test' })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setSubject(sub)
    .setIssuer('https://clerk.test')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(await importJWK(JSON.parse(e.TEST_PRIVATE_JWK), 'RS256'));

const call = async (path: string, as?: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers);
  if (as) headers.set('Authorization', `Bearer ${await token(as)}`);
  if (init.body) headers.set('Content-Type', 'application/json');
  return SELF.fetch(`https://api.test${path}`, { ...init, headers });
};

/** The Worker with a D1 binding that refuses every query the way D1 does: the documented text, wrapped in D1_ERROR. */
const refusing = (message: string): D1Database => {
  const fail = async () => {
    throw new Error(`D1_ERROR: ${message}`, { cause: new Error(message) });
  };
  const statement = { bind: () => statement, all: fail, first: fail, run: fail, raw: fail };
  return { prepare: () => statement, batch: fail, exec: fail, dump: fail, withSession: () => ({ prepare: () => statement, batch: fail }) } as unknown as D1Database;
};
const callWith = async (db: D1Database, path: string, as?: string) => {
  const headers = new Headers();
  if (as) headers.set('Authorization', `Bearer ${await token(as)}`);
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(`https://api.test${path}`, { headers }), { ...e, DB: db }, ctx);
  await waitOnExecutionContext(ctx);
  return res;
};

// Texts as Cloudflare documents them (d1/observability/debug-d1 and the 2026-09-01 free-tier changelog, read 2026-12-11).
const READ_LIMIT = "Your account has exceeded D1's free tier daily row read limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";
const WRITE_LIMIT = "Your account has exceeded D1's free tier daily row write limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";
const OVERLOADED = 'D1 DB is overloaded. Requests queued for too long.';

afterEach(async () => {
  resetUsageForTests();
  await e.DB.exec('DELETE FROM analytics_events');
  await e.DB.exec('DELETE FROM usage_day');
});

describe('when D1 itself refuses a query', () => {
  it.each([
    ['read', READ_LIMIT],
    ['write', WRITE_LIMIT],
  ])('for the daily %s limit, sync gets the same pause as the meter, never a retryable 500', async (_kind, message) => {
    const res = await callWith(refusing(message), '/api/sync/pull?since=0', 'user_limit');
    expect(res.status).toBe(503);
    expect(res.headers.get('Gylio-Usage')).toBe('shed');
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThanOrEqual(60);
    const text = await res.text();
    expect(JSON.parse(text)).toMatchObject({ error: { code: 'SYNC_PAUSED' } });
    // The platform's wording (and its "upgrade" advice) is never shown to a person.
    expect(text).not.toMatch(/D1|Upgrade/);
  });

  it('after one refusal, keeps shedding without asking D1 until the re-check time', async () => {
    expect((await callWith(refusing(READ_LIMIT), '/api/sync/pull?since=0', 'user_limit')).status).toBe(503);
    // A healthy binding now: the Worker still sheds, because the meter alone could be behind the platform's count.
    const res = await callWith(e.DB, '/api/sync/pull?since=0', 'user_limit');
    expect(res.status).toBe(503);
    expect(res.headers.get('Gylio-Usage')).toBe('shed');
    resetUsageForTests();
    expect((await callWith(e.DB, '/api/sync/pull?since=0', 'user_limit')).status).toBe(200);
  });

  it('when overloaded, asks for a short wait with its own code', async () => {
    const res = await callWith(refusing(OVERLOADED), '/api/sync/pull?since=0', 'user_limit');
    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBe('30');
    expect(res.headers.get('Gylio-Usage')).toBeNull();
    expect(await res.json()).toMatchObject({ error: { code: 'DATABASE_BUSY' } });
  });

  it('for anything else, still answers an unexplained 500', async () => {
    const res = await callWith(refusing('no such table: records'), '/api/sync/pull?since=0', 'user_limit');
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ error: { code: 'INTERNAL' } });
  });

  it('health reports the database as reachable but out of allowance, not as missing', async () => {
    const res = await callWith(refusing(READ_LIMIT), '/api/v1/health');
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ ok: false, database: true, usageOk: false });
  });
});

describe('health', () => {
  it('checks all four tables in one statement', async () => {
    const seen: string[] = [];
    const spy = new Proxy(e.DB, {
      get(target, key) {
        if (key === 'prepare') return (sql: string) => (seen.push(sql), target.prepare(sql));
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const res = await callWith(spy, '/api/v1/health');
    expect(res.status).toBe(200);
    const probes = seen.filter((sql) => /FROM (records|identities|analytics_events|feedback_reports)\b/.test(sql));
    expect(probes, seen.join('\n')).toHaveLength(1);
    for (const table of ['records', 'identities', 'analytics_events', 'feedback_reports']) expect(probes[0]).toContain(`FROM ${table} `);
  });
});

// ---- Admin analytics: reading only the props the summaries use must not change a single number. ----

type Seed = SummaryEvent & { eventId: string };
const insertEvents = async (events: Seed[]) => {
  for (let i = 0; i < events.length; i += 16) {
    const chunk = events.slice(i, i + 16);
    await e.DB.prepare(`INSERT INTO analytics_events (eventId, name, sessionId, signedIn, props, receivedAt) VALUES ${chunk.map(() => '(?, ?, ?, ?, ?, ?)').join(', ')}`)
      .bind(...chunk.flatMap((ev) => [ev.eventId, ev.name, ev.sessionId, ev.signedIn ? 1 : 0, JSON.stringify(ev.props), ev.receivedAt]))
      .run();
  }
};
const admin = async (path: string) => {
  const res = await call(path, 'admin_one');
  expect(res.status, path).toBe(200);
  return (await res.json()) as Record<string, unknown>;
};
const withoutWindow = ({ from: _from, to: _to, days: _days, truncated: _truncated, ...rest }: Record<string, unknown>) => rest;

// Values as analytics.ts stores them: short strings (control characters included), finite numbers, booleans.
const value = fc.oneof(fc.string({ maxLength: 100 }), fc.constantFrom('A', 'B', 'control', 'reached', 'extra_given', 'see_pro', 'good', 'poor', 'LCP', 'INP', '1', '7', '28', '\u0001\u0002'), fc.double({ noNaN: true, noDefaultInfinity: true, min: -1e6, max: 1e6 }), fc.integer({ min: 0, max: 30 }), fc.boolean());
const key = fc.constantFrom('experiment', 'variant', 'days', 'step', 'provider', 'placement', 'metric', 'value', 'rating', 'kind', 'note', 'label', 'taskId');
// The keys the summaries read, with values that make them count (an exposure to the routine test, a vital with a
// number, a known step), each present or not, on top of unrelated keys.
const relevant = fc.record(
  {
    experiment: fc.constantFrom('routine_free_limit', 'paywall_copy', 'x'),
    variant: fc.constantFrom('A', 'B', 'control', true, 3),
    days: fc.constantFrom(1, 7, 28, '7', 2),
    step: fc.constantFrom('reached', 'extra_given', 'see_pro', 'other'),
    provider: fc.constantFrom('carbon', 'house', '\u0001x'),
    placement: fc.constantFrom('sidebar', 'footer'),
    metric: fc.constantFrom('LCP', 'INP', 'CLS', 'FCP', 'TTFB', 'XYZ'),
    value: fc.oneof(fc.double({ noNaN: true, noDefaultInfinity: true, min: 0, max: 10_000 }), fc.constant('12')),
    rating: fc.constantFrom('good', 'poor', 'needs-improvement', false),
    kind: fc.constantFrom('error', 'unhandledrejection', 'x'.repeat(100)),
  },
).chain((all) =>
  // Most keys present on most events, some dropped, so both "has it" and "lacks it" are drawn often.
  fc.subarray(Object.keys(all), { maxLength: 3 }).map((dropped) => Object.fromEntries(Object.entries(all).filter(([k]) => !dropped.includes(k)))),
);
const name = fc.constantFrom('experiment_exposure', 'routine_days', 'routine_limit', 'routine_created', 'routine_deleted', 'ad_impression', 'ad_click', 'web_vital', 'client_error', 'paywall_viewed', 'trial_started', 'checkout_opened', 'checkout_completed', 'task_completed');

describe('admin analytics and health read narrowed props', () => {
  it('give exactly what the summaries give on the full stored events', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.record({ name, sessionId: fc.constantFrom('s1', 's2', 's3', 's4'), signedIn: fc.boolean(), props: fc.tuple(fc.dictionary(key, value, { maxKeys: 6 }), relevant).map(([noise, kept]) => ({ ...noise, ...kept })), age: fc.integer({ min: 0, max: DAY_MS - 60_000 }) }), { minLength: 5, maxLength: 60 }),
        async (drawn) => {
          await e.DB.exec('DELETE FROM analytics_events');
          const now = Date.now();
          const events: Seed[] = drawn.map((d, i) => ({ eventId: `ev-${String(i).padStart(6, '0')}`, name: d.name, sessionId: d.sessionId, signedIn: d.signedIn, props: d.props, receivedAt: now - d.age }));
          await insertEvents(events);
          const byTime = [...events].sort((a, b) => a.receivedAt - b.receivedAt || a.eventId.localeCompare(b.eventId));
          const analytics = await admin('/api/admin/analytics?days=1');
          const expected = summarize(byTime, { from: 0, to: 0 });
          expect(withoutWindow(analytics)).toEqual(withoutWindow(expected));
          expect(withoutWindow(await admin('/api/admin/health?days=1'))).toEqual(healthSummary(byTime));
        },
      ),
      { numRuns: 30 },
    );
  });

  it('pages through more events than one page, counting each once even when many share a timestamp', async () => {
    const at = Date.now() - 1000;
    // 5,000 is one page; 3,000 of these share one millisecond, so the cursor must break ties by event id.
    const events: Seed[] = Array.from({ length: 6_200 }, (_, i) => ({
      eventId: `pg-${String(i).padStart(6, '0')}`, name: 'task_completed', sessionId: `s${i % 7}`, signedIn: false, props: {}, receivedAt: i < 3_000 ? at - 5 : at - 5 + (i % 4),
    }));
    await insertEvents(events);
    const analytics = await admin('/api/admin/analytics?days=1');
    expect(analytics).toMatchObject({ events: 6_200, sessions: 7, truncated: false });
  }, 120_000);
});

// ---- Export: streamed in pages, nothing lost, nothing someone else's. ----

describe('export', () => {
  it('streams every live record in key order across many pages, with the reports, metered as one request', async () => {
    // Create the person through the API (the test cap is 5 records), then add rows past the cap directly.
    expect((await call('/api/tasks/first', 'user_export', { method: 'PUT', body: JSON.stringify({ title: 'First' }) })).status).toBeLessThan(300);
    const { userId } = (await e.DB.prepare("SELECT userId FROM records WHERE id = 'first'").first<{ userId: string }>())!;
    const rows = Array.from({ length: 250 }, (_, i) => [userId, 'tasks', `t${i}`, JSON.stringify({ title: `Task ${i}` }), 1, i === 17 ? 1 : 0, 1, 100 + i]);
    for (let i = 0; i < rows.length; i += 10) {
      const chunk = rows.slice(i, i + 10);
      await e.DB.prepare(`INSERT INTO records (userId, entity, id, data, updatedAt, deleted, version, seq) VALUES ${chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ')}`).bind(...chunk.flat()).run();
    }
    await e.DB.exec('DELETE FROM usage_day');

    const res = await call('/api/me/export', 'user_export');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toMatch(/^application\/json/);
    const body = (await res.json()) as { exportedAt: number; records: { entity: string; id: string; seq: number }[]; reports: unknown[] };
    expect(body.records).toHaveLength(250); // 251 stored, one deleted
    expect(body.records.map((r) => r.id)).not.toContain('t17');
    const keys = body.records.map((r) => `${r.entity}\u0000${r.id}`);
    expect(keys).toEqual([...keys].sort());
    expect(new Set(body.records.map((r) => r.id)).size).toBe(250);
    expect(body.reports).toEqual([]);

    // The later pages are read after the response started, so they are added to the meter then and stored with the
    // next flush (here the next request): two requests in all, and every page's reads.
    expect((await call('/api/v1/health')).status).toBe(200);
    const usage = await e.DB.prepare('SELECT COALESCE(SUM(reads),0) AS reads, COALESCE(SUM(requests),0) AS requests FROM usage_day').first<{ reads: number; requests: number }>();
    expect(usage!.requests).toBe(2);
    expect(usage!.reads).toBeGreaterThanOrEqual(251);
    await e.DB.prepare('DELETE FROM records WHERE userId = ?').bind(userId).run();
  });
});

describe('export while another device edits', () => {
  it('exports a record edited between pages once, not twice', async () => {
    expect((await call('/api/tasks/a000', 'user_export_edit', { method: 'PUT', body: JSON.stringify({ title: 'First' }) })).status).toBeLessThan(300);
    const { userId } = (await e.DB.prepare("SELECT userId FROM records WHERE id = 'a000'").first<{ userId: string }>())!;
    const rows = Array.from({ length: 249 }, (_, i) => [userId, 'tasks', `a${String(i + 1).padStart(3, '0')}`, '{"title":"T"}', 1, 0, 1, 10 + i]);
    for (let i = 0; i < rows.length; i += 10) {
      const chunk = rows.slice(i, i + 10);
      await e.DB.prepare(`INSERT INTO records (userId, entity, id, data, updatedAt, deleted, version, seq) VALUES ${chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ')}`).bind(...chunk.flat()).run();
    }
    // Called in this isolate, so the body is the Worker's own stream and nothing reads ahead of this test.
    const ctx = createExecutionContext();
    const res = await worker.fetch(new Request('https://api.test/api/me/export', { headers: { Authorization: `Bearer ${await token('user_export_edit')}` } }), e as never, ctx);
    const reader = res.body!.getReader();
    let out = new TextDecoder().decode((await reader.read()).value);
    // The first page has gone out. Another device now edits a record from it, which gives that record the newest seq.
    const top = (await e.DB.prepare('SELECT MAX(seq) AS seq FROM records WHERE userId = ?').bind(userId).first<{ seq: number }>())!.seq;
    await e.DB.prepare("UPDATE records SET seq = ?, data = '{\"title\":\"Edited\"}' WHERE userId = ? AND id = 'a005'").bind(top + 1, userId).run();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      out += new TextDecoder().decode(value);
    }
    await waitOnExecutionContext(ctx);
    const ids = (JSON.parse(out) as { records: { id: string }[] }).records.map((r) => r.id);
    expect(ids).toHaveLength(250);
    expect(new Set(ids).size).toBe(250);
    await e.DB.prepare('DELETE FROM records WHERE userId = ?').bind(userId).run();
  });
});

// ---- Retention cron ----

describe('analytics retention', () => {
  const ages = async (now: number) =>
    (await e.DB.prepare('SELECT receivedAt FROM analytics_events ORDER BY receivedAt').all<{ receivedAt: number }>()).results.map((r) => Math.round((now - r.receivedAt) / DAY_MS));
  const seedAges = (now: number, days: number[]) =>
    insertEvents(days.map((d, i) => ({ eventId: `ret-${String(i).padStart(6, '0')}`, name: 'task_completed', sessionId: 's', signedIn: false, props: {}, receivedAt: now - d * DAY_MS })));

  it('keeps 365 days by default, honours a shorter setting, and never cuts into the 90-day dashboard', async () => {
    const now = Date.now();
    await seedAges(now, [400, 366, 364, 120, 10]);
    expect(await pruneAnalytics({}, new MeteredDb(e.DB), now)).toMatchObject({ deleted: 2, more: false });
    expect(await ages(now)).toEqual([364, 120, 10]);
    await pruneAnalytics({ ANALYTICS_RETENTION_DAYS: '100' }, new MeteredDb(e.DB), now);
    expect(await ages(now)).toEqual([10]);
    await seedAges(now, [95, 80]);
    await pruneAnalytics({ ANALYTICS_RETENTION_DAYS: '7' }, new MeteredDb(e.DB), now);
    expect(await ages(now)).toEqual([80, 10]);
  });

  it('writes at most its per-run cap, oldest first, and finishes the backlog on the next run', async () => {
    const now = Date.now();
    const perRun = Math.floor(MAX_WRITES_PER_RUN / WRITES_PER_ROW);
    await seedAges(now, [...Array.from({ length: perRun + 500 }, (_, i) => 500 + (i % 50)), 30]);
    const first = new MeteredDb(e.DB);
    expect(await pruneAnalytics({ USAGE_CACHE_MS: '0' } as never, first, now)).toMatchObject({ deleted: perRun, more: true });
    expect(first.writes).toBeLessThanOrEqual(MAX_WRITES_PER_RUN);
    expect(await pruneAnalytics({ USAGE_CACHE_MS: '0' } as never, new MeteredDb(e.DB), now)).toMatchObject({ deleted: 500, more: false });
    expect(await ages(now)).toEqual([30]);
  }, 120_000);

  it('spends only what is left before sync would be shed, counting index writes', async () => {
    // 85,000 of the 100,000 daily writes are used and sync is shed at 90%, so 5,000 writes are left: 1,666 events.
    const now = Date.now();
    await seedAges(now, Array.from({ length: 2_000 }, (_, i) => 400 + (i % 30)));
    await e.DB.prepare('INSERT INTO usage_day (day, reads, writes, requests) VALUES (?, 0, 85000, 0)').bind(new Date().toISOString().slice(0, 10)).run();
    expect(await pruneAnalytics({ USAGE_CACHE_MS: '0' } as never, new MeteredDb(e.DB), now)).toMatchObject({ deleted: 1_666, more: true });
    await e.DB.prepare('UPDATE usage_day SET writes = 89999').run();
    expect(await pruneAnalytics({ USAGE_CACHE_MS: '0' } as never, new MeteredDb(e.DB), now)).toMatchObject({ deleted: 0, more: true });
    expect((await ages(now)).length).toBe(334);
  });

  it('does nothing while sync is being shed', async () => {
    const now = Date.now();
    await seedAges(now, [500]);
    await e.DB.prepare('INSERT INTO usage_day (day, reads, writes, requests) VALUES (?, 4900000, 0, 0)').bind(new Date().toISOString().slice(0, 10)).run();
    expect(await pruneAnalytics({ USAGE_CACHE_MS: '0' } as never, new MeteredDb(e.DB), now)).toEqual({ skipped: 'shedding' });
    expect(await ages(now)).toEqual([500]);
  });

  it('runs from the Worker cron', async () => {
    const now = Date.now();
    await seedAges(now, [600, 5]);
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: '23 9 * * *', scheduledTime: now }), e as never, ctx);
    await waitOnExecutionContext(ctx);
    expect(await ages(now)).toEqual([5]);
  });
});
