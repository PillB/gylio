// Who gets in while sign-up is closed, after PyArcana's tests/tester-onboarding.test.mjs: an admin grants access to an
// email address or a sign-in id, and only then can that person create an account. These pin who can and cannot get
// through, and that a revoke or an expiry ends access while sign-up is still closed.
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { importJWK, SignJWT } from 'jose';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../src/index';
import { resetGateCacheForTests } from '../src/accessGate';
import { resetIdentityCacheForTests } from '../src/identity';
import { emailHint, grantState, validateGrant, validateRevoke } from '../src/access';

const e = env as unknown as { TEST_PRIVATE_JWK: string; DB: D1Database };
const NOW = Date.UTC(2026, 11, 11);

const token = async (sub: string, claims: Record<string, unknown> = {}) =>
  new SignJWT({ azp: 'https://app.test', ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setSubject(sub)
    .setIssuer('https://clerk.test')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(await importJWK(JSON.parse(e.TEST_PRIVATE_JWK), 'RS256'));

/** Calls the Worker deployed with sign-up closed (no holder) or open. */
const call = async (path: string, as: string, init: RequestInit & { claims?: Record<string, unknown>; open?: boolean } = {}) => {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${await token(as, init.claims)}`);
  if (init.body) headers.set('Content-Type', 'application/json');
  const bindings = Object.create(env, { HOLDER_NAME: { value: init.open ? 'Titular de prueba' : '', enumerable: true } });
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(`https://api.test${path}`, { ...init, headers }), bindings, ctx);
  await waitOnExecutionContext(ctx);
  return res;
};
const grant = (body: Record<string, unknown>, as = 'admin_one') => call('/api/admin/access', as, { method: 'POST', body: JSON.stringify(body) });
const revoke = (id: string, reason = 'test over', as = 'admin_one') => call(`/api/admin/access/${id}/revoke`, as, { method: 'POST', body: JSON.stringify({ reason }) });
const pull = (as: string, init: { claims?: Record<string, unknown>; open?: boolean } = {}) => call('/api/sync/pull?since=0', as, init);
const code = async (res: Response) => ((await res.json()) as { error?: { code: string } }).error?.code;
const accountOf = (subject: string) => e.DB.prepare('SELECT userId, grantId FROM identities WHERE subject = ?').bind(subject).first<{ userId: string; grantId: string | null }>();

beforeEach(() => {
  resetIdentityCacheForTests();
  resetGateCacheForTests();
});

describe('the rules, without the database', () => {
  it('takes exactly one of email or subject, a known role, 1 to 3650 days or null, and a short note', async () => {
    expect(await validateGrant({ email: 'a@b.co', subject: 'user_1', role: 'tester', days: 30 }, NOW)).toEqual({ error: 'give exactly one of email or subject' });
    expect(await validateGrant({ role: 'tester', days: 30 }, NOW)).toEqual({ error: 'give exactly one of email or subject' });
    expect(await validateGrant({ email: 'not-an-address', role: 'tester', days: 30 }, NOW)).toEqual({ error: 'email is not a valid address' });
    expect(await validateGrant({ subject: 'a b', role: 'tester', days: 30 }, NOW)).toMatchObject({ error: expect.stringContaining('subject') });
    expect(await validateGrant({ subject: 'user_1', role: 'admin', days: 30 }, NOW)).toMatchObject({ error: expect.stringContaining('role') });
    for (const days of [0, 3651, 1.5, '30']) expect(await validateGrant({ subject: 'user_1', role: 'tester', days }, NOW)).toMatchObject({ error: expect.stringContaining('days') });
    expect(await validateGrant({ subject: 'user_1', role: 'invited', days: null, note: 'x'.repeat(201) }, NOW)).toMatchObject({ error: expect.stringContaining('note') });
    expect(await validateGrant({ subject: ' user_1 ', role: 'invited', days: null }, NOW)).toEqual({ value: { target: 'subject:user_1', emailHint: null, role: 'invited', note: null, expiresAt: null, pro: false, requestId: null } });
    expect(await validateGrant({ subject: 'user_1', role: 'tester', days: 2 }, NOW)).toMatchObject({ value: { expiresAt: NOW + 2 * 86_400_000 } });
  });

  it('stores an address only as a hash and a hint, the same for any case or spacing', async () => {
    const a = await validateGrant({ email: ' Ana.Perez@Gmail.com ', role: 'tester', days: 30 }, NOW);
    const b = await validateGrant({ email: 'ana.perez@gmail.com', role: 'tester', days: 30 }, NOW);
    const dotless = await validateGrant({ email: 'anaperez@gmail.com', role: 'tester', days: 30 }, NOW);
    if (!('value' in a) || !('value' in b) || !('value' in dotless)) throw new Error('expected valid grants');
    expect(a.value.target).toBe(b.value.target);
    expect(a.value.target).toMatch(/^email:[0-9a-f]{64}$/);
    expect(dotless.value.target).not.toBe(a.value.target);
    expect(emailHint('Ana.Perez@Gmail.com')).toBe('a...@gmail.com');
  });

  it('needs a revoke reason, and tells active, expired and revoked apart', () => {
    expect(validateRevoke({})).toMatchObject({ error: expect.any(String) });
    expect(validateRevoke({ reason: '  ' })).toMatchObject({ error: expect.any(String) });
    expect(grantState({ revokedAt: null, expiresAt: null }, NOW)).toBe('active');
    expect(grantState({ revokedAt: null, expiresAt: NOW }, NOW)).toBe('expired');
    expect(grantState({ revokedAt: NOW - 1, expiresAt: NOW + 1 }, NOW)).toBe('revoked');
  });
});

describe('getting in while sign-up is closed', () => {
  it('lets an admin create an account, so the admin can sign in before anyone else', async () => {
    expect(await accountOf('admin_two')).toBeNull();
    const res = await call('/api/me/admin', 'admin_two');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ admin: true });
    expect((await accountOf('admin_two'))?.grantId).toBeNull();
  });

  it('refuses someone who signs in before the grant and stores nothing, then lets them in once granted by sign-in id', async () => {
    const before = await pull('user_tester_1');
    expect(before.status).toBe(503);
    expect(await code(before)).toBe('SIGNUP_CLOSED');
    expect(await accountOf('user_tester_1')).toBeNull();

    const granted = await grant({ subject: 'user_tester_1', role: 'tester', days: 30, note: 'beta round 1' });
    expect(granted.status).toBe(201);
    const view = (await granted.json()) as { id: string; who: string; kind: string; state: string };
    expect(view).toMatchObject({ who: 'user_tester_1', kind: 'subject', state: 'active' });

    expect((await pull('user_tester_1')).status).toBe(200);
    expect((await accountOf('user_tester_1'))?.grantId).toBe(view.id);
  });

  it('matches a grant by the email in the session token, whatever its case, and never by an address that differs by a dot', async () => {
    expect((await grant({ email: 'Ana.Perez@gmail.com', role: 'invited', days: null })).status).toBe(201);
    expect((await pull('user_ana', { claims: { email: 'ana.perez@GMAIL.com' } })).status).toBe(200);
    expect(await code(await pull('user_dotless', { claims: { email: 'anaperez@gmail.com' } }))).toBe('SIGNUP_CLOSED');
    expect(await code(await pull('user_no_claim'))).toBe('SIGNUP_CLOSED');
  });

  it('never stores the address, in the grant or in the audit log', async () => {
    await grant({ email: 'private.person@example.org', role: 'tester', days: 7 });
    const grants = JSON.stringify((await e.DB.prepare('SELECT * FROM access_grants').all()).results);
    const audit = JSON.stringify((await e.DB.prepare('SELECT * FROM admin_audit').all()).results);
    expect(grants).not.toContain('private.person');
    expect(audit).not.toContain('private.person');
    expect(grants).toContain('p...@example.org');
  });

  it('ends access when the grant is revoked, keeps the data, and lets everyone in once sign-up opens', async () => {
    const { id } = (await (await grant({ subject: 'user_revoked', role: 'tester', days: 30 })).json()) as { id: string };
    expect((await pull('user_revoked')).status).toBe(200);
    const revoked = await revoke(id, 'round finished');
    expect(revoked.status).toBe(200);
    expect(await revoked.json()).toMatchObject({ state: 'revoked', revokeReason: 'round finished' });

    const after = await pull('user_revoked');
    expect(after.status).toBe(403);
    expect(await code(after)).toBe('ACCESS_ENDED');
    expect(await accountOf('user_revoked')).not.toBeNull();
    expect((await pull('user_revoked', { open: true })).status).toBe(200);
  });

  it('does not bring an erased account back with a token that is still valid', async () => {
    expect((await pull('user_twice', { open: true })).status).toBe(200);
    const erased = await accountOf('user_twice');
    expect((await call('/api/me', 'user_twice', { method: 'DELETE', open: true })).status).toBe(204);

    // Another device still holds a session token: no new account, and nothing is stored.
    const write = await call('/api/tasks/late', 'user_twice', { method: 'PUT', body: JSON.stringify({ title: 'Late' }), open: true });
    expect(write.status).toBe(403);
    expect(await code(write)).toBe('ACCOUNT_DELETED');
    expect(await accountOf('user_twice')).toBeNull();

    // An isolate that still remembered the account could have written under the old id: the daily cron removes it.
    await e.DB.prepare("INSERT INTO records (userId, entity, id, data, seq, version, updatedAt, deleted) VALUES (?, 'tasks', 'orphan', '{}', 1, 1, 0, 0)").bind(erased!.userId).run();
    await e.DB.prepare('UPDATE deleted_accounts SET deletedAt = deletedAt - 3600000').run();
    const ctx = createExecutionContext();
    await worker.scheduled!({} as ScheduledController, env as never, ctx);
    await waitOnExecutionContext(ctx);
    expect(await e.DB.prepare('SELECT COUNT(*) AS n FROM records WHERE userId = ?').bind(erased!.userId).first('n')).toBe(0);
    expect(await e.DB.prepare('SELECT COUNT(*) AS n FROM deleted_accounts').first('n')).toBe(0);

    // Later the same sign-in may start again, from empty.
    expect((await pull('user_twice', { open: true })).status).toBe(200);
  });

  it('lets someone whose access ended erase their data, and stores nothing for a stranger who asks', async () => {
    const { id } = (await (await grant({ subject: 'user_erase', role: 'tester', days: 30 })).json()) as { id: string };
    expect((await call('/api/tasks/mine', 'user_erase', { method: 'PUT', body: JSON.stringify({ title: 'Mine' }) })).status).toBeLessThan(300);
    const account = await accountOf('user_erase');
    await revoke(id);
    expect(await code(await pull('user_erase'))).toBe('ACCESS_ENDED');

    expect((await call('/api/me', 'user_erase', { method: 'DELETE' })).status).toBe(204);
    expect(await accountOf('user_erase')).toBeNull();
    const left = await e.DB.prepare('SELECT COUNT(*) AS n FROM records WHERE userId = ?').bind(account!.userId).first<{ n: number }>();
    expect(left?.n).toBe(0);

    expect((await call('/api/me', 'user_stranger', { method: 'DELETE' })).status).toBe(204);
    expect(await accountOf('user_stranger')).toBeNull();
  });

  it('ends access when the grant expires, and an expired grant lets no one new in', async () => {
    await e.DB.prepare(
      "INSERT INTO access_grants (id, target, emailHint, role, note, createdAt, createdBy, expiresAt) VALUES ('g_old', 'subject:user_expired', NULL, 'tester', NULL, 1, 'admin_one', 2)",
    ).run();
    expect(await code(await pull('user_expired'))).toBe('SIGNUP_CLOSED');
    await e.DB.prepare("INSERT INTO identities (provider, subject, userId, createdAt, grantId) VALUES ('clerk', 'user_was_in', 'u_was_in', 1, 'g_old')").run();
    expect(await code(await pull('user_was_in'))).toBe('ACCESS_ENDED');
  });

  it('lets the same person back in, with the same account and data, when access is given again by id or by email', async () => {
    const { id } = (await (await grant({ subject: 'user_back', role: 'tester', days: 30 })).json()) as { id: string };
    expect((await call('/api/tasks/kept', 'user_back', { method: 'PUT', body: JSON.stringify({ title: 'Kept' }) })).status).toBeLessThan(300);
    const before = await accountOf('user_back');
    await revoke(id);
    expect(await code(await pull('user_back'))).toBe('ACCESS_ENDED');

    const again = (await (await grant({ subject: 'user_back', role: 'invited', days: null })).json()) as { id: string };
    const res = await pull('user_back');
    expect(res.status).toBe(200);
    expect(((await res.json()) as { records: { id: string }[] }).records.map((r) => r.id)).toEqual(['kept']);
    expect(await accountOf('user_back')).toEqual({ userId: before!.userId, grantId: again.id });

    // Ended again, then given back by the address in the session token instead.
    await revoke(again.id);
    expect(await code(await pull('user_back', { claims: { email: 'back@example.org' } }))).toBe('ACCESS_ENDED');
    await grant({ email: 'back@example.org', role: 'tester', days: 7 });
    expect((await pull('user_back', { claims: { email: 'back@example.org' } })).status).toBe(200);
    expect((await accountOf('user_back'))?.userId).toBe(before!.userId);
  });

  it('keeps accounts made while sign-up was open working after it closes', async () => {
    expect((await pull('user_early', { open: true })).status).toBe(200);
    expect((await pull('user_early')).status).toBe(200);
  });
});

describe('the admin side', () => {
  it('answers 403 to anyone not in ADMIN_SUBJECTS, granted or not', async () => {
    await grant({ subject: 'user_sneaky', role: 'tester', days: 30 });
    const res = await grant({ subject: 'user_friend', role: 'tester', days: 30 }, 'user_sneaky');
    expect(res.status).toBe(403);
    expect((await call('/api/admin/access', 'user_sneaky')).status).toBe(403);
  });

  it('lists grants by state with how many accounts each let in, and writes one audit row per change', async () => {
    const { id: usedId } = (await (await grant({ subject: 'user_listed', role: 'tester', days: 30 })).json()) as { id: string };
    await pull('user_listed');
    const { id: goneId } = (await (await grant({ subject: 'user_gone', role: 'invited', days: null })).json()) as { id: string };
    await revoke(goneId);

    const active = (await (await call('/api/admin/access', 'admin_one')).json()) as { grants: { id: string; accounts: number }[] };
    expect(active.grants.find((g) => g.id === usedId)?.accounts).toBe(1);
    expect(active.grants.some((g) => g.id === goneId)).toBe(false);
    const revoked = (await (await call('/api/admin/access?state=revoked', 'admin_one')).json()) as { grants: { id: string }[] };
    expect(revoked.grants.map((g) => g.id)).toContain(goneId);

    const audit = (await e.DB.prepare('SELECT action, target, actor FROM admin_audit WHERE target IN (?, ?) ORDER BY at').bind(usedId, goneId).all()).results;
    expect(audit).toEqual([
      { action: 'access.grant', target: usedId, actor: 'admin_one' },
      { action: 'access.grant', target: goneId, actor: 'admin_one' },
      { action: 'access.revoke', target: goneId, actor: 'admin_one' },
    ]);
  });

  it('refuses a second revoke and an unknown grant without writing an audit row', async () => {
    const { id } = (await (await grant({ subject: 'user_twice', role: 'tester', days: 30 })).json()) as { id: string };
    expect((await revoke(id)).status).toBe(200);
    expect((await revoke(id)).status).toBe(409);
    expect((await revoke('no-such-grant')).status).toBe(404);
    const rows = (await e.DB.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE action = 'access.revoke' AND target IN (?, 'no-such-grant')").bind(id).first<{ n: number }>())!;
    expect(rows.n).toBe(1);
  });

  it('answers 400 with the reason for a bad request', async () => {
    const res = await grant({ subject: 'user_x', role: 'owner', days: 30 });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain('role');
  });
});

// Pro through a grant, after PyArcana's gift and tester grants (grants.mjs) and its entitlement tests. The Worker takes no
// payments, so these pin the only two ways in: being an admin, or a live grant marked pro for this subject or email.
describe('Pro from a grant', () => {
  const entitlement = async (as: string, claims?: Record<string, unknown>) =>
    (await (await call('/api/me/entitlement', as, { claims })).json()) as { plan: string; source: string | null; expiresAt: string | null; isAdmin: boolean };

  it('checks pro and requestId like every other field', async () => {
    expect(await validateGrant({ subject: 'user_1', role: 'tester', days: 30, pro: 'yes' }, NOW)).toEqual({ error: 'pro must be true or false' });
    for (const requestId of ['short', 'has space in it', 'x'.repeat(101), 42]) {
      expect(await validateGrant({ subject: 'user_1', role: 'tester', days: 30, requestId }, NOW)).toMatchObject({ error: expect.stringContaining('requestId') });
    }
    expect(await validateGrant({ subject: 'user_1', role: 'tester', days: 30, pro: true, requestId: 'req_12345678' }, NOW)).toMatchObject({ value: { pro: true, requestId: 'req_12345678' } });
  });

  it('gives an admin Pro with no end, and says so is an admin', async () => {
    expect(await entitlement('admin_one')).toMatchObject({ plan: 'pro', source: null, expiresAt: null, isAdmin: true });
  });

  it('gives Pro only for a grant marked pro, until that grant ends', async () => {
    await grant({ subject: 'user_plain', role: 'tester', days: 30 });
    expect(await entitlement('user_plain')).toMatchObject({ plan: 'free', source: null, expiresAt: null, isAdmin: false });

    const before = Date.now();
    const made = (await (await grant({ subject: 'user_pro', role: 'invited', days: 30, pro: true })).json()) as { pro: boolean; expiresAt: number };
    expect(made.pro).toBe(true);
    const answer = await entitlement('user_pro');
    expect(answer).toMatchObject({ plan: 'pro', source: 'gift', isAdmin: false });
    const ends = Date.parse(answer.expiresAt!);
    expect(ends).toBe(made.expiresAt);
    expect(ends - before).toBeGreaterThanOrEqual(30 * 86_400_000);
    expect(ends - before).toBeLessThan(30 * 86_400_000 + 60_000);
  });

  it('matches a pro grant by the email in the session token, and never gives it to someone else', async () => {
    await grant({ email: 'friend@example.org', role: 'invited', days: null, pro: true });
    expect(await entitlement('user_friend_pro', { email: 'Friend@Example.org' })).toMatchObject({ plan: 'pro', expiresAt: null });
    const stranger = await call('/api/me/entitlement', 'user_stranger', { claims: { email: 'stranger@example.org' }, open: true });
    expect(await stranger.json()).toMatchObject({ plan: 'free' });
  });

  it('ends Pro at once when the grant is revoked or has expired', async () => {
    const { id } = (await (await grant({ subject: 'user_pro_revoked', role: 'tester', days: 30, pro: true })).json()) as { id: string };
    expect((await entitlement('user_pro_revoked')).plan).toBe('pro');
    await revoke(id, 'test round over');
    // Sign-up is open here so the account still gets through; Pro alone is what this checks.
    const after = (await (await call('/api/me/entitlement', 'user_pro_revoked', { open: true })).json()) as { plan: string };
    expect(after.plan).toBe('free');

    await e.DB.prepare(
      "INSERT INTO access_grants (id, target, emailHint, role, note, createdAt, createdBy, expiresAt, pro) VALUES ('g_pro_old', 'subject:user_pro_expired', NULL, 'tester', NULL, 1, 'admin_one', 2, 1)",
    ).run();
    const expired = (await (await call('/api/me/entitlement', 'user_pro_expired', { open: true })).json()) as { plan: string };
    expect(expired.plan).toBe('free');
  });

  it('runs Pro to the last end of several pro grants, or no end if any has none', async () => {
    await grant({ subject: 'user_stacked', role: 'tester', days: 7, pro: true });
    const longer = (await (await grant({ subject: 'user_stacked', role: 'tester', days: 90, pro: true })).json()) as { expiresAt: number };
    expect(Date.parse((await entitlement('user_stacked')).expiresAt!)).toBe(longer.expiresAt);
    await grant({ subject: 'user_stacked', role: 'invited', days: null, pro: true });
    expect((await entitlement('user_stacked')).expiresAt).toBeNull();
  });
});

describe('gaps the validation panel found', () => {
  const ADMIN_ROUTES: [string, string, string?][] = [
    ['GET', '/api/admin/access'],
    ['POST', '/api/admin/access', JSON.stringify({ subject: 'user_victim', role: 'tester', days: 30, pro: true })],
    ['POST', '/api/admin/access/any-id/revoke', JSON.stringify({ reason: 'x' })],
    ['GET', '/api/admin/analytics?days=1'],
    ['GET', '/api/admin/health?days=1'],
    ['GET', '/api/admin/feedback'],
    ['PATCH', '/api/admin/feedback/any-id', JSON.stringify({ status: 'triaged' })],
  ];

  it('keeps every admin route from a person with a Pro grant (403), from a grant holder signing in for the first time (403), and from someone with neither an account nor a grant while sign-up is closed (503)', async () => {
    await grant({ subject: 'user_pro_holder', role: 'invited', days: null, pro: true });
    for (const [method, path, body] of ADMIN_ROUTES) {
      expect((await call(path, 'user_pro_holder', { method, body })).status, `${method} ${path}`).toBe(403);
      expect((await call(path, 'user_pro_holder', { method, body, open: true })).status, `${method} ${path}, sign-up open`).toBe(403);
      const stranger = await call(path, 'user_no_account', { method, body });
      expect(stranger.status, `${method} ${path}, no account`).toBe(503);
      expect(await code(stranger)).toBe('SIGNUP_CLOSED');
    }
    await grant({ subject: 'user_granted_new', role: 'tester', days: 30, pro: false });
    for (const [method, path, body] of ADMIN_ROUTES) {
      expect((await call(path, 'user_granted_new', { method, body })).status, `${method} ${path}, grant but no account yet`).toBe(403);
    }
    expect((await e.DB.prepare("SELECT COUNT(*) AS n FROM access_grants WHERE target = 'subject:user_victim'").first<{ n: number }>())!.n).toBe(0);
  });

  it('writes no grant when its audit row cannot be written, because both are one batch', async () => {
    await e.DB.prepare("CREATE TRIGGER fail_audit BEFORE INSERT ON admin_audit WHEN NEW.actor = 'admin_two' BEGIN SELECT RAISE(ABORT, 'audit refused'); END").run();
    try {
      const res = await grant({ subject: 'user_unaudited', role: 'tester', days: 30, pro: true }, 'admin_two');
      expect(res.status).toBeGreaterThanOrEqual(500);
    } finally {
      await e.DB.prepare('DROP TRIGGER fail_audit').run();
    }
    expect((await e.DB.prepare("SELECT COUNT(*) AS n FROM access_grants WHERE target = 'subject:user_unaudited'").first<{ n: number }>())!.n).toBe(0);
  });

  it('gives no Pro for a live grant stored without the pro column, as grants made before migration 0006 are', async () => {
    await e.DB.prepare(
      "INSERT INTO access_grants (id, target, emailHint, role, note, createdAt, createdBy, expiresAt) VALUES ('g_before_0006', 'subject:user_before_0006', NULL, 'tester', NULL, 1, 'admin_one', NULL)",
    ).run();
    const res = await call('/api/me/entitlement', 'user_before_0006');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ plan: 'free' });
  });
});

describe('one grant per request, after PyArcana\'s requestId', () => {
  const countFor = async (target: string) =>
    (await e.DB.prepare("SELECT COUNT(*) AS n FROM access_grants WHERE target = ?").bind(target).first<{ n: number }>())!.n;

  it('answers a repeated request with the grant it made, and writes one grant and one audit row', async () => {
    const body = { subject: 'user_double_click', role: 'tester', days: 30, pro: true, requestId: 'req_double_click' };
    const first = await grant(body);
    expect(first.status).toBe(201);
    const made = (await first.json()) as { id: string };
    const again = await grant(body);
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ id: made.id, deduplicated: true });
    expect(await countFor('subject:user_double_click')).toBe(1);
    const audit = (await e.DB.prepare('SELECT detail FROM admin_audit WHERE target = ?').bind(made.id).all<{ detail: string }>()).results;
    expect(audit).toHaveLength(1);
    expect(JSON.parse(audit[0].detail)).toMatchObject({ role: 'tester', pro: true });
  });

  it('refuses the same requestId for a different grant, and keeps each admin\'s keys apart', async () => {
    expect((await grant({ subject: 'user_key', role: 'tester', days: 30, requestId: 'req_shared_key' })).status).toBe(201);
    for (const changed of [{ days: 7 }, { days: null }, { pro: true }, { role: 'invited' }, { subject: 'user_other' }, { note: 'changed' }]) {
      const res = await grant({ subject: 'user_key', role: 'tester', days: 30, requestId: 'req_shared_key', ...changed });
      expect(res.status).toBe(409);
      expect(await code(res)).toBe('IDEMPOTENCY_MISMATCH');
    }
    expect(await countFor('subject:user_key')).toBe(1);
    expect((await grant({ subject: 'user_key', role: 'tester', days: 30, requestId: 'req_shared_key' }, 'admin_two')).status).toBe(201);
    expect(await countFor('subject:user_key')).toBe(2);
  });

  it('makes a new grant every time when no requestId is sent, as before', async () => {
    await grant({ subject: 'user_no_key', role: 'tester', days: 30 });
    await grant({ subject: 'user_no_key', role: 'tester', days: 30 });
    expect(await countFor('subject:user_no_key')).toBe(2);
  });
});
