import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../utils/authToken', () => ({ authHeaders: async (extra?: Record<string, string>) => ({ ...(extra ?? {}) }) }));
import { analyticsUploadEnabled, nextDelayMs, resetUploadForTests, retryAfterMs, startAnalyticsUpload, uploadOnce } from './upload';

const queue = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `evt-${String(i).padStart(4, '0')}`, signedIn: true, name: 'paywall_viewed', sessionId: 's', ts: i }));

beforeEach(() => {
  localStorage.clear();
  resetUploadForTests();
});

describe('uploadOnce', () => {
  it('sends at most 50 events and keeps the rest queued', async () => {
    localStorage.setItem('analytics:queue', JSON.stringify(queue(60)));
    const fetchImpl = vi.fn().mockResolvedValue(new Response('{}', { status: 202 }));
    expect(await uploadOnce(fetchImpl)).toBe(50);
    const sent = JSON.parse(fetchImpl.mock.calls[0][1].body).events;
    expect(sent).toHaveLength(50);
    // The id travels with the event so the server can drop a re-sent copy.
    expect(sent[0]).toEqual({ id: 'evt-0000', signedIn: true, name: 'paywall_viewed', sessionId: 's' });
    expect(JSON.parse(localStorage.getItem('analytics:queue') as string)).toHaveLength(10);
  });

  it('keeps everything when offline or the server fails', async () => {
    localStorage.setItem('analytics:queue', JSON.stringify(queue(3)));
    expect(await uploadOnce(vi.fn().mockRejectedValue(new TypeError('offline')))).toBe(0);
    resetUploadForTests();
    expect(await uploadOnce(vi.fn().mockResolvedValue(new Response('', { status: 503 })))).toBe(0);
    expect(JSON.parse(localStorage.getItem('analytics:queue') as string)).toHaveLength(3);
  });

  it('does not lose events that were queued while the upload was in flight', async () => {
    localStorage.setItem('analytics:queue', JSON.stringify(queue(2)));
    const fetchImpl = vi.fn().mockImplementation(async () => {
      localStorage.setItem('analytics:queue', JSON.stringify([...queue(2), { id: 'evt-late', name: 'trial_started', sessionId: 's', ts: 9 }]));
      return new Response('{}', { status: 202 });
    });
    await uploadOnce(fetchImpl);
    expect(JSON.parse(localStorage.getItem('analytics:queue') as string)).toEqual([{ id: 'evt-late', name: 'trial_started', sessionId: 's', ts: 9 }]);
  });
});

// Each send is a Worker request against the account's 100,000 a day. On Dec 11 the account went over, and a refused send
// used to be retried every 20 seconds by every open tab, so a refusal at half the allowance fed itself.
describe('waiting after a refusal', () => {
  const t0 = 1_000_000;
  const respond = (status: number, retryAfter?: string) => vi.fn().mockResolvedValue(new Response('', { status, headers: retryAfter ? { 'Retry-After': retryAfter } : {} }));

  it('waits as long as the server says when analytics are paused, and sends again after that', async () => {
    localStorage.setItem('analytics:queue', JSON.stringify(queue(3)));
    const paused = respond(503, '1800');
    await uploadOnce(paused, () => t0);
    const accepted = respond(202);
    const tries = [t0 + 20_000, t0 + 60_000, t0 + 1_799_000].map(async (at) => ({ at: at - t0, sent: await uploadOnce(accepted, () => at) }));
    expect(await Promise.all(tries)).toEqual([{ at: 20_000, sent: 0 }, { at: 60_000, sent: 0 }, { at: 1_799_000, sent: 0 }]);
    expect({ fetches: accepted.mock.calls.length, sent: await uploadOnce(accepted, () => t0 + 1_800_000) }).toEqual({ fetches: 0, sent: 3 });
  });

  it("waits after Cloudflare's 429 at the daily limit as well, which names no wait", async () => {
    localStorage.setItem('analytics:queue', JSON.stringify(queue(3)));
    await uploadOnce(respond(429), () => t0);
    const next = respond(202);
    expect({ at20s: await uploadOnce(next, () => t0 + 20_000), fetches: next.mock.calls.length }).toEqual({ at20s: 0, fetches: 0 });
  });

  it('stops for the rest of the page when the origin is refused, since that does not change while it is open', async () => {
    localStorage.setItem('analytics:queue', JSON.stringify(queue(3)));
    await uploadOnce(respond(403), () => t0);
    const later = respond(202);
    expect({ dayLater: await uploadOnce(later, () => t0 + 86_400_000), fetches: later.mock.calls.length }).toEqual({ dayLater: 0, fetches: 0 });
  });

  it('counts the wait from when the answer arrives, so a slow refusal does not use up its own wait', async () => {
    localStorage.setItem('analytics:queue', JSON.stringify(queue(3)));
    const times = [t0, t0 + 120_000];
    await uploadOnce(respond(503, '60'), () => times.shift() ?? t0 + 120_000);
    const next = respond(202);
    expect({ rightAfter: await uploadOnce(next, () => t0 + 120_001), fetches: next.mock.calls.length }).toEqual({ rightAfter: 0, fetches: 0 });
    expect(await uploadOnce(next, () => t0 + 180_000)).toBe(3);
  });

  it('starts over at once after a send is accepted', async () => {
    localStorage.setItem('analytics:queue', JSON.stringify(queue(60)));
    await uploadOnce(vi.fn().mockRejectedValue(new TypeError('offline')), () => t0);
    expect(await uploadOnce(respond(202), () => t0 + 2 * 60_000)).toBe(50);
    expect(await uploadOnce(respond(202), () => t0 + 2 * 60_000 + 1)).toBe(10);
  });

  it('doubles the wait from one minute to half an hour, with a named wait never shorter than a minute', () => {
    const mid = () => 0.5;
    expect([1, 2, 3, 6, 12].map((n) => nextDelayMs(n, null, mid))).toEqual([60_000, 120_000, 240_000, 1_800_000, 1_800_000]);
    expect({ named: nextDelayMs(1, 5_000, mid), jitterLow: nextDelayMs(1, null, () => 0), jitterHigh: nextDelayMs(1, null, () => 1) })
      .toEqual({ named: 60_000, jitterLow: 48_000, jitterHigh: 72_000 });
  });

  it.each([
    ['1800', 1_800_000],
    ['99999', 3_600_000],
    ['', null],
    ['Wed, 21 Oct 2026 07:28:00 GMT', null],
    [null, null],
  ])('reads Retry-After %j as %j ms', (header, ms) => {
    expect(retryAfterMs(header)).toBe(ms);
  });
});

describe('which builds send analytics', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    ['the Cloudflare build (the Worker stores them)', { VITE_SYNC_ENABLED: 'true', VITE_BILLING_ENABLED: 'false' }, true],
    ['a build with the old server', { VITE_SYNC_ENABLED: '', VITE_BILLING_ENABLED: 'true' }, true],
    ['the GitHub Pages preview, which has no API', { VITE_SYNC_ENABLED: '', VITE_BILLING_ENABLED: 'false' }, false],
  ])('%s', async (_build, flags, sends) => {
    for (const [name, value] of Object.entries(flags)) vi.stubEnv(name, value);
    localStorage.setItem('analytics:queue', JSON.stringify(queue(3)));
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    expect(analyticsUploadEnabled()).toBe(sends);
    const stop = startAnalyticsUpload();
    await vi.waitFor(() => expect(fetchMock.mock.calls.length > 0).toBe(sends));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual(sends ? ['/api/analytics/events'] : []);
    stop();
  });
});
