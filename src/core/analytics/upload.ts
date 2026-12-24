/**
 * upload — sends queued analytics events to the Gylio API in small batches.
 *
 * Runs when the build has an API to send them to: the Cloudflare build (the
 * Worker stores them; VITE_SYNC_ENABLED=true) or a build with the old server
 * (VITE_BILLING_ENABLED=true). The GitHub Pages preview keeps events local. Events leave the queue only after the server
 * accepted them, so going offline loses nothing.
 *
 * Every send is a Worker request, and the account's free allowance is 100,000 a day shared with sync. So a refused or
 * failed send waits before the next one: the server's Retry-After when it names one (the Worker sends it when analytics
 * are paused at half the allowance, and Cloudflare's 429 at the limit), otherwise a doubling wait from one minute to
 * half an hour. A 403 means this page's origin is not allowed, which does not change while the page is open, so it
 * stops sending until the next load. Without this, every open tab retried every 20 seconds all day once refused.
 */
import { authHeaders } from '../utils/authToken';
import { apiUrl } from '../utils/apiUrl';
import { serverFeaturesEnabled } from '../utils/serverFeatures';
import { syncEnabled } from '../sync/flag';

const QUEUE_KEY = 'analytics:queue';
const BATCH = 50;
/** How often queued events are sent while the page is open; leaving the page sends at once. */
export const INTERVAL_MS = 60_000;
const FIRST_BACKOFF_MS = 60_000;
const MAX_BACKOFF_MS = 30 * 60_000;

type Queued = { id?: string; signedIn?: boolean; name: string; props?: Record<string, unknown>; sessionId: string };

function readQueue(): Queued[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
    return Array.isArray(parsed) ? (parsed.filter((event) => event && typeof event === 'object') as Queued[]) : [];
  } catch {
    return [];
  }
}

/** Drop the first `count` events: the ones just sent. Newer events stay queued. */
function dropSent(count: number) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(readQueue().slice(count)));
  } catch {
    // Storage blocked: nothing to clean up.
  }
}

let sending = false;
let failures = 0;
let nextAttemptAt = 0;
let stopped = false;

/** For tests: forget earlier refusals. */
export const resetUploadForTests = (): void => {
  sending = false;
  failures = 0;
  nextAttemptAt = 0;
  stopped = false;
};

/** Seconds from a Retry-After header (the delta form the Worker and Cloudflare send), or null. Capped at an hour. */
export const retryAfterMs = (header: string | null): number | null => {
  const seconds = Number(header);
  return header !== null && header.trim() !== '' && Number.isFinite(seconds) && seconds >= 0 ? Math.min(seconds, 3600) * 1000 : null;
};

/** When the next send may go: the server's wait when it named one, otherwise a doubling wait with some jitter. */
export const nextDelayMs = (failureCount: number, named: number | null, random: () => number = Math.random): number => {
  if (named !== null) return Math.max(named, FIRST_BACKOFF_MS);
  const doubled = Math.min(MAX_BACKOFF_MS, FIRST_BACKOFF_MS * 2 ** Math.max(0, failureCount - 1));
  return Math.round(doubled * (0.8 + 0.4 * random()));
};

const refused = (now: number, named: number | null) => {
  failures += 1;
  nextAttemptAt = now + nextDelayMs(failures, named);
};

/** What one answer means for the queue and the next send; returns how many events left the queue. */
const settle = (response: Response, count: number, now: number): number => {
  // 400 means the batch itself is unusable; drop it so it can't block the queue forever.
  if (response.ok || response.status === 400) {
    dropSent(count);
    failures = 0;
    nextAttemptAt = 0;
    return count;
  }
  if (response.status === 403) stopped = true;
  else refused(now, retryAfterMs(response.headers.get('Retry-After')));
  return 0;
};

/** `clock` is read before the send and again when it settles, so a slow answer does not use up the wait it asks for. */
export async function uploadOnce(fetchImpl: typeof fetch = fetch, clock: () => number = Date.now): Promise<number> {
  if (sending || stopped || clock() < nextAttemptAt) return 0;
  const batch = readQueue().slice(0, BATCH);
  if (!batch.length) return 0;
  sending = true;
  try {
    const body = JSON.stringify({ events: batch.map(({ id, signedIn, name, props, sessionId }) => ({ id, signedIn, name, props, sessionId })) });
    const response = await fetchImpl(apiUrl('/api/analytics/events'), {
      method: 'POST',
      headers: await authHeaders({ 'Content-Type': 'application/json' }),
      body,
      keepalive: body.length < 60_000,
    });
    return settle(response, batch.length, clock());
  } catch {
    refused(clock(), null);
    return 0;
  } finally {
    sending = false;
  }
}

/** Whether this build has an API that stores analytics. */
export const analyticsUploadEnabled = (): boolean => syncEnabled() || serverFeaturesEnabled();

export function startAnalyticsUpload(): () => void {
  if (!analyticsUploadEnabled()) return () => undefined;
  const timer = window.setInterval(() => { void uploadOnce(); }, INTERVAL_MS);
  const onHide = () => { if (document.visibilityState === 'hidden') void uploadOnce(); };
  document.addEventListener('visibilitychange', onHide);
  void uploadOnce();
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onHide);
  };
}
