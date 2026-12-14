/**
 * D1 refusals that are not bugs, told apart by the messages Cloudflare documents
 * (developers.cloudflare.com/d1/observability/debug-d1 and the 2026-09-01 free-tier enforcement changelog, read
 * 2026-12-11). Matching is on those documented phrases only: anything else stays an unexplained 500, so a real bug
 * is never hidden behind a "try later".
 *
 * Why it matters: the usage meter is per isolate and flushes on a timer, so it can be behind the platform's own
 * count. When the platform's hard daily cap refuses a query first, the app used to get `500 INTERNAL`, which the
 * sync engine treats as an unexplained failure and retries with backoff all day. Mapped to the same 503 the meter
 * sends, the app pauses sync until midnight UTC and says so.
 */
export type D1Refusal = 'daily-limit' | 'overloaded';

const DAILY_LIMIT = /exceeded D1's free tier daily row (read|write) limit/i;
const OVERLOADED = /D1 DB is overloaded/i;

const messagesOf = (error: unknown): string[] => {
  const out: string[] = [];
  let current: unknown = error;
  // D1 wraps the storage error; the documented text can be on the error or on its cause.
  for (let depth = 0; current && depth < 3; depth += 1) {
    if (current instanceof Error) out.push(current.message);
    else if (typeof current === 'string') out.push(current);
    current = current instanceof Error ? (current as Error & { cause?: unknown }).cause : undefined;
  }
  return out;
};

export const d1Refusal = (error: unknown): D1Refusal | null => {
  const messages = messagesOf(error);
  if (messages.some((m) => DAILY_LIMIT.test(m))) return 'daily-limit';
  if (messages.some((m) => OVERLOADED.test(m))) return 'overloaded';
  return null;
};

/** Seconds a device should wait after D1 said it is overloaded. Cloudflare advises backoff with jitter; the app adds its own. */
export const OVERLOADED_RETRY_SECONDS = 30;
