import { describe, expect, it } from 'vitest';
import { healthSummary, percentile } from '../../src/health';
import type { SummaryEvent } from '../../src/summarize';

const ev = (name: string, sessionId: string, props: Record<string, unknown>): SummaryEvent => ({ name, sessionId, signedIn: false, props, receivedAt: 0 });
const vital = (sessionId: string, metric: string, value: number, rating: string) => ev('web_vital', sessionId, { metric, value, rating });

describe('percentile', () => {
  it('uses the nearest rank: p75 of 1..8 is 6, of one value is that value, of none is null', () => {
    expect(percentile([8, 1, 7, 2, 6, 3, 5, 4], 0.75)).toBe(6);
    expect(percentile([42], 0.75)).toBe(42);
    expect(percentile([], 0.75)).toBeNull();
  });
});

describe('healthSummary', () => {
  const events = [
    vital('a', 'LCP', 1800, 'good'), vital('b', 'LCP', 2200, 'good'), vital('c', 'LCP', 3000, 'needs-improvement'), vital('d', 'LCP', 5200, 'poor'),
    vital('a', 'CLS', 0.02, 'good'),
    ev('web_vital', 'a', { metric: 'LCP', value: 'NaN', rating: 'good' }), // not a number: ignored, not counted
    ev('client_error', 'c', { kind: 'TypeError', where: 'a.js:1' }), ev('client_error', 'c', { kind: 'TypeError', where: 'a.js:2' }), ev('client_error', 'd', { kind: 'RangeError', where: 'b.js:3' }),
    ev('task_completed', 'e', {}),
  ];
  const out = healthSummary(events);

  it('reports the p75 and the good and poor shares of each vital', () => {
    const lcp = out.vitals.find((v) => v.metric === 'LCP')!;
    expect(lcp).toEqual({ metric: 'LCP', samples: 4, p75: 3000, good: 0.5, poor: 0.25 });
    expect(out.vitals.find((v) => v.metric === 'INP')).toEqual({ metric: 'INP', samples: 0, p75: null, good: 0, poor: 0 });
  });

  it('counts errors by class and the sessions that were free of them', () => {
    expect(out.errors).toEqual({ total: 3, sessions: 2, kinds: [{ kind: 'TypeError', count: 2 }, { kind: 'RangeError', count: 1 }] });
    expect(out.sessions).toBe(5);
    expect(out.crashFreeSessions).toBeCloseTo(0.6, 10);
  });

  it('has no crash-free figure when there are no sessions', () => {
    expect(healthSummary([]).crashFreeSessions).toBeNull();
  });
});
