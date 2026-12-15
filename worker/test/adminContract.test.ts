// The admin screens read these answers by field name. The field lists live in the app
// (src/features/billing/adminContract.ts, pinned to the app's types by the compiler); this checks the Worker's real
// answers against them, in both directions, so a renamed or dropped field fails here and not as a blank panel.
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { importJWK, SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import worker from '../src/index';
import { ACCESS_GRANT_KEYS, ANALYTICS_KEYS, HEALTH_KEYS } from '../../src/features/billing/adminContract';

const e = env as unknown as { TEST_PRIVATE_JWK: string };

const admin = async (path: string, init: RequestInit = {}) => {
  const jwt = await new SignJWT({ azp: 'https://app.test' })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setSubject('admin_one')
    .setIssuer('https://clerk.test')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(await importJWK(JSON.parse(e.TEST_PRIVATE_JWK), 'RS256'));
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${jwt}`);
  if (init.body) headers.set('Content-Type', 'application/json');
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(`https://api.test${path}`, { ...init, headers }), env, ctx);
  await waitOnExecutionContext(ctx);
  expect(res.status, `${init.method ?? 'GET'} ${path}`).toBeLessThan(300);
  return (await res.json()) as Record<string, unknown>;
};

const sorted = (keys: string[]) => [...keys].sort();

describe('admin answers match what the admin screens read', () => {
  it('an access grant has exactly the fields the app declares, when made, listed and revoked', async () => {
    const made = await admin('/api/admin/access', { method: 'POST', body: JSON.stringify({ subject: 'user_contract', role: 'tester', days: 5, pro: true }) });
    expect(sorted(Object.keys(made)), 'POST /api/admin/access').toEqual(sorted([...ACCESS_GRANT_KEYS]));
    const listed = (await admin('/api/admin/access?state=all')) as { state: string; grants: Record<string, unknown>[] };
    expect(listed.state).toBe('all');
    expect(listed.grants.length, 'the grant just made is listed').toBeGreaterThan(0);
    for (const g of listed.grants) expect(sorted(Object.keys(g)), 'GET /api/admin/access').toEqual(sorted([...ACCESS_GRANT_KEYS]));
    const revoked = await admin(`/api/admin/access/${made.id}/revoke`, { method: 'POST', body: JSON.stringify({ reason: 'contract test' }) });
    expect(sorted(Object.keys(revoked)), 'POST /api/admin/access/:id/revoke').toEqual(sorted([...ACCESS_GRANT_KEYS]));
  });

  it('the analytics summary carries every field the dashboard reads', async () => {
    const summary = await admin('/api/admin/analytics?days=7');
    for (const key of ANALYTICS_KEYS) expect(summary, `GET /api/admin/analytics lacks "${key}"`).toHaveProperty(key);
  });

  it('the health summary has exactly the fields the app declares', async () => {
    const health = await admin('/api/admin/health?days=7');
    expect(sorted(Object.keys(health)), 'GET /api/admin/health').toEqual(sorted([...HEALTH_KEYS]));
  });
});
