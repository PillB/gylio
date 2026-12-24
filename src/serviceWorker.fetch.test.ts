/**
 * What the service worker keeps for later. It once kept whatever came back: an error page replaced the app's
 * start page, and a missing script, which the host answers with index.html and 200, was stored as that script.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (event: unknown) => void;

const handlers = new Map<string, Handler>();
const stored = new Map<string, Response>();
const cache = {
  put: async (request: { url: string }, response: Response) => { stored.set(request.url, response); },
  match: async (request: { url: string } | string) => stored.get(typeof request === 'string' ? request : request.url),
  add: async () => undefined,
};
const ORIGIN = 'https://gylio.test';

const answer = (status: number, type: string) => new Response('body', { status, headers: { 'content-type': type } });

/** Sends one GET through the worker, with the network answering `network`, and lets the writes finish. */
const get = async (path: string, mode: RequestMode, destination: string, network: Response) => {
  vi.stubGlobal('fetch', vi.fn(async () => network));
  let responded: Promise<Response> | undefined;
  handlers.get('fetch')!({
    request: { method: 'GET', url: `${ORIGIN}${path}`, mode, destination },
    respondWith: (value: Promise<Response>) => { responded = value; },
  });
  const response = await responded;
  await new Promise((resolve) => setTimeout(resolve, 0));
  return response;
};
const kept = (path: string) => stored.has(`${ORIGIN}${path}`);

describe('what the service worker keeps', () => {
  beforeEach(async () => {
    vi.resetModules();
    handlers.clear();
    stored.clear();
    vi.stubGlobal('self', {
      addEventListener: (name: string, handler: Handler) => handlers.set(name, handler),
      registration: { scope: `${ORIGIN}/` },
      location: { origin: ORIGIN },
    });
    vi.stubGlobal('caches', { open: async () => cache, match: async (request: { url: string }) => cache.match(request) });
    await import('./service-worker');
  });

  it('keeps a page and a script that arrived properly', async () => {
    await get('/tasks', 'navigate', 'document', answer(200, 'text/html'));
    await get('/assets/app-1.js', 'cors', 'script', answer(200, 'text/javascript'));
    expect(kept('/tasks')).toBe(true);
    expect(kept('/assets/app-1.js')).toBe(true);
  });

  it('passes an error page through without keeping it', async () => {
    const response = await get('/tasks', 'navigate', 'document', answer(503, 'text/html'));
    expect(response?.status).toBe(503);
    expect(kept('/tasks')).toBe(false);
    await get('/assets/app-1.js', 'cors', 'script', answer(404, 'text/plain'));
    expect(kept('/assets/app-1.js')).toBe(false);
  });

  it('does not keep the start page under the name of a missing script or style', async () => {
    await get('/assets/gone-2.js', 'cors', 'script', answer(200, 'text/html; charset=utf-8'));
    await get('/assets/gone-2.css', 'no-cors', 'style', answer(200, 'text/html'));
    expect(kept('/assets/gone-2.js')).toBe(false);
    expect(kept('/assets/gone-2.css')).toBe(false);
  });

  it('never keeps an answer from the account server, even when it is opened as a page', async () => {
    await get('/api/me/export', 'navigate', 'document', answer(200, 'application/json'));
    expect(kept('/api/me/export')).toBe(false);
  });

  it('brings the open app forward when a reminder is tapped, and opens it when none is open', async () => {
    const focus = vi.fn(async () => undefined);
    const openWindow = vi.fn(async () => undefined);
    const tap = async (windows: { focus: () => Promise<undefined> }[]) => {
      Object.assign(self, { clients: { matchAll: async () => windows, openWindow } });
      const close = vi.fn();
      let done: Promise<unknown> | undefined;
      handlers.get('notificationclick')!({ notification: { close }, waitUntil: (value: Promise<unknown>) => { done = value; } });
      await done;
      expect(close).toHaveBeenCalled();
    };
    await tap([{ focus }]);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(openWindow).not.toHaveBeenCalled();
    await tap([]);
    expect(openWindow).toHaveBeenCalledWith(`${ORIGIN}/`);
  });
});
