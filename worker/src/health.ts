/**
 * Field health from the stored events: Core Web Vitals (p75, the figure Google's thresholds are judged at) and
 * uncaught errors, with the share of sessions that had none. Pure: events in, numbers out. Kept apart from
 * summarize.ts, which must stay identical to the old server's summary.
 */
import type { SummaryEvent } from './summarize';

export const VITAL_METRICS = ['LCP', 'INP', 'CLS', 'FCP', 'TTFB'];

/** Nearest-rank percentile of an unsorted list; null when empty. */
export const percentile = (values: number[], p: number): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
};

const numberOf = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

const vitals = (events: SummaryEvent[]) =>
  VITAL_METRICS.map((metric) => {
    const rows = events.filter((e) => e.name === 'web_vital' && e.props.metric === metric && numberOf(e.props.value) !== null);
    const share = (rating: string) => (rows.length ? rows.filter((e) => e.props.rating === rating).length / rows.length : 0);
    return { metric, samples: rows.length, p75: percentile(rows.map((e) => e.props.value as number), 0.75), good: share('good'), poor: share('poor') };
  });

const errors = (events: SummaryEvent[]) => {
  const rows = events.filter((e) => e.name === 'client_error');
  const kinds = new Map<string, number>();
  for (const e of rows) kinds.set(String(e.props.kind), (kinds.get(String(e.props.kind)) ?? 0) + 1);
  return {
    total: rows.length,
    sessions: new Set(rows.map((e) => e.sessionId)).size,
    kinds: [...kinds].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind)),
  };
};

export const healthSummary = (events: SummaryEvent[]) => {
  const sessions = new Set(events.map((e) => e.sessionId)).size;
  const failing = errors(events);
  return { sessions, vitals: vitals(events), errors: failing, crashFreeSessions: sessions ? 1 - failing.sessions / sessions : null };
};
