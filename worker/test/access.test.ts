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
    expect(await validateGrant({ subject: ' user_1 ', role: 'invited', days: null }, NOW)).toEqual({ value: { target: 'subject:user_1', emailHint: null, role: 'invited', note: null, expiresAt: null } });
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
