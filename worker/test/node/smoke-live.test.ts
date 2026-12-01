import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error plain ES module script, no types
import { runChecks } from '../../../scripts/smoke-live.mjs';

type Check = { name: string; ok: boolean; detail: string };
const SECURE = { 'strict-transport-security': 'max-age=1', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' };
let server: http.Server | undefined;

async function serve(handler: (path: string) => { status: number; type?: string; body?: string; headers?: Record<string, string>; delay?: number }) {
  server = http.createServer((req, res) => {
    const out = handler(req.url ?? '/');
    setTimeout(() => {
      res.writeHead(out.status, { 'content-type': out.type ?? 'text/plain', ...(out.headers ?? {}) });
      res.end(out.body ?? '');
    }, out.delay ?? 0);
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const healthy = (path: string) => {
  if (path === '/') return { status: 200, type: 'text/html', body: '<div id="root"></div>', headers: SECURE };
  if (path === '/api/v1/health') return { status: 200, type: 'application/json', body: '{}' };
  if (path === '/api/sync/pull') return { status: 401 };
  if (path === '/manifest.json') return { status: 200, type: 'application/json', body: '{"name":"Gylio"}' };
  return { status: 404 };
};
const failures = (checks: Check[]) => checks.filter((c) => !c.ok).map((c) => c.name);

afterEach(async () => {
  await new Promise((resolve) => (server ? server.close(resolve) : resolve(null)));
  server = undefined;
});

describe('synthetic live check', () => {
  it('passes against a healthy site', async () => {
    expect(failures(await runChecks(await serve(healthy)))).toEqual([]);
  });

  it('names the security headers a deploy dropped', async () => {
    const base = await serve((p) => (p === '/' ? { ...healthy(p), headers: { 'x-frame-options': 'DENY' } } : healthy(p)));
    const checks: Check[] = await runChecks(base);
    expect(failures(checks)).toEqual(['home page security headers']);
    expect(checks.find((c) => !c.ok)?.detail).toContain('strict-transport-security');
  });

  it('fails a private route that answers a visitor', async () => {
    expect(failures(await runChecks(await serve((p) => (p === '/api/sync/pull' ? { status: 200 } : healthy(p)))))).toEqual(['private route refuses a visitor']);
  });

  it('fails a health check over its latency budget', async () => {
    const base = await serve((p) => (p === '/api/v1/health' ? { ...healthy(p), delay: 1700 } : healthy(p)));
    expect(failures(await runChecks(base))).toEqual(['health within 1500 ms']);
  }, 10_000);

  it('reports an unreachable site instead of throwing', async () => {
    const base = await serve(healthy);
    await new Promise((resolve) => server!.close(resolve));
    const checks: Check[] = await runChecks(base);
    expect(failures(checks)).toEqual(['home page', 'health', 'auth', 'manifest']);
    expect(checks[0].detail).toContain(base);
  });
});
