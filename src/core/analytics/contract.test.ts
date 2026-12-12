/**
 * The contract between the app's analytics and the Worker that stores them, checked from both sides in one place:
 * events made by the app's own `track`, sent by its own `uploadOnce`, read by the Worker's own `validateEvents`.
 * The Worker drops an event whose name or session id it does not accept, without an error, so a name the app sends
 * but the Worker refuses would vanish from every report. This test is where that shows.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_EVENTS, validateEvents } from '../../../worker/src/analytics';

vi.mock('../utils/authToken', () => ({ authHeaders: async (extra?: Record<string, string>) => ({ ...(extra ?? {}) }) }));
import { Events, track } from './index';
import { uploadOnce } from './upload';

/** Sends what is queued through the app's uploader and returns the body the Worker would receive. */
async function sentBodies(): Promise<Record<string, unknown>[]> {
  const bodies: Record<string, unknown>[] = [];
  const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return new Response('{}', { status: 202 });
  });
  while ((await uploadOnce(fetchImpl as unknown as typeof fetch)) > 0);
  return bodies;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('analytics contract between the app and the Worker', () => {
  it('stores every event name the app defines, under the id the app gave it', async () => {
    const names = Object.values(Events);
    for (const name of names) track(name, { screen: 'tasks', count: 3, done: true });
    const stored = (await sentBodies()).flatMap((body) => {
      const checked = validateEvents(body, 1);
      if ('error' in checked) throw new Error(checked.error);
      return checked.events;
    });
    expect(stored.map((e) => e.name)).toEqual(names);
    // An id the Worker accepts is kept, so a re-sent batch is counted once; a refused id would be replaced by srv-…
    expect(stored.filter((e) => e.eventId.startsWith('srv-'))).toEqual([]);
    expect(stored[0].props).toEqual({ screen: 'tasks', count: 3, done: true });
  });

  it('sends no batch larger than the Worker accepts', async () => {
    for (let i = 0; i < MAX_EVENTS * 2 + 7; i += 1) track(Events.APP_OPEN);
    const sizes = (await sentBodies()).map((body) => (body.events as unknown[]).length);
    expect(sizes).toEqual([MAX_EVENTS, MAX_EVENTS, 7]);
  });

  it('uses a session id the Worker accepts, including when session storage is refused', async () => {
    const real = Object.getOwnPropertyDescriptor(window, 'sessionStorage')!;
    const refuse = () => {
      throw new DOMException('refused', 'SecurityError');
    };
    Object.defineProperty(window, 'sessionStorage', { configurable: true, value: { getItem: refuse, setItem: refuse } });
    try {
      track(Events.APP_OPEN);
    } finally {
      Object.defineProperty(window, 'sessionStorage', real);
    }
    track(Events.APP_OPEN);
    const [body] = await sentBodies();
    const checked = validateEvents(body, 1);
    expect('events' in checked ? checked.events.map((e) => e.name) : checked).toEqual(['app_open', 'app_open']);
  });
});
