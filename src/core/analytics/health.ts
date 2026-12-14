/**
 * health — how the app behaves on real devices: Core Web Vitals and uncaught errors, sent through the same
 * privacy-checked analytics path as every other event (no new vendor, no new endpoint).
 *
 * Privacy: an error is reduced to its class name and the script file and line it came from. The message and the
 * stack are never sent, because they can contain what a person typed. A vital is a name, a rounded number and
 * Google's own rating. Neither carries an account id or text.
 *
 * Volume: at most ERROR_CAP errors per page load, one per distinct place, so a loop cannot flood the queue.
 */
export const ERROR_CAP = 5;

type Track = (name: string, props?: Record<string, unknown>) => void;

const CLASS_NAME = /^[A-Za-z]{1,40}$/;
const FILE_NAME = /([A-Za-z0-9._-]{1,60})(?:[?#].*)?$/;

/** The class name and the place of an uncaught error or rejection; never its message. */
export function describeError(event: { error?: unknown; reason?: unknown; filename?: string; lineno?: number }): { kind: string; where: string } {
  const source = 'reason' in event ? event.reason : event.error;
  const name = source instanceof Error ? source.name : '';
  const kind = CLASS_NAME.test(name) ? name : 'Error';
  if ('reason' in event) return { kind, where: 'promise' };
  const file = event.filename?.split('/').pop()?.match(FILE_NAME)?.[1] ?? 'unknown';
  return { kind, where: `${file}:${Number.isFinite(event.lineno) ? event.lineno : 0}` };
}

/** CLS is a small ratio (keep three decimals); the others are milliseconds. */
export const roundVital = (metric: string, value: number): number => (metric === 'CLS' ? Math.round(value * 1000) / 1000 : Math.round(value));

export function reportErrors(target: Pick<Window, 'addEventListener' | 'removeEventListener'>, send: Track): () => void {
  const seen = new Set<string>();
  const handle = (event: ErrorEvent | PromiseRejectionEvent) => {
    const { kind, where } = describeError(event as never);
    const key = `${kind}@${where}`;
    if (seen.size >= ERROR_CAP || seen.has(key)) return;
    seen.add(key);
    send('client_error', { kind, where });
  };
  target.addEventListener('error', handle as EventListener);
  target.addEventListener('unhandledrejection', handle as EventListener);
  return () => {
    target.removeEventListener('error', handle as EventListener);
    target.removeEventListener('unhandledrejection', handle as EventListener);
  };
}

/** Starts both reports. The vitals library loads after the page, so it never counts against the first-visit budget. */
export function startHealthTelemetry(send: Track, target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window): () => void {
  const stopErrors = reportErrors(target, send);
  let stopped = false;
  import('web-vitals')
    .then(({ onCLS, onFCP, onINP, onLCP, onTTFB }) => {
      const report = ({ name, value, rating }: { name: string; value: number; rating: string }) => {
        if (!stopped) send('web_vital', { metric: name, value: roundVital(name, value), rating });
      };
      [onCLS, onFCP, onINP, onLCP, onTTFB].forEach((observe) => observe(report));
    })
    .catch(() => undefined);
  return () => {
    stopped = true;
    stopErrors();
  };
}
