import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ES module script, no types
import { computeSlo } from '../../../scripts/slo-report.mjs';

const NOW = Date.parse('2026-12-07T12:00:00Z');
const run = (hoursAgo: number, conclusion: string) => ({ created_at: new Date(NOW - hoursAgo * 3_600_000).toISOString(), conclusion });

describe('computeSlo', () => {
  it('counts 1 failure in 200 checks as exactly the whole 99.5% budget (burn rate 1, still within)', () => {
    const runs = Array.from({ length: 200 }, (_, i) => run(i + 1, i === 5 ? 'failure' : 'success'));
    const r = computeSlo(runs, NOW, 30);
    expect(r.availability).toBeCloseTo(0.995, 10);
    expect(r.burnRate).toBeCloseTo(1, 6);
    expect(r.status).toBe('within budget');
  });

  it('flags two failures in 200 checks as burning twice the budget', () => {
    const runs = Array.from({ length: 200 }, (_, i) => run(i + 1, i < 2 ? 'failure' : 'success'));
    const r = computeSlo(runs, NOW, 30);
    expect(r.burnRate, JSON.stringify(r)).toBeCloseTo(2, 6);
    expect(r.status).toBe('SLO at risk');
  });

  it('ignores runs outside the window, cancelled runs and unfinished runs', () => {
    const runs = [run(10, 'success'), run(24 * 8, 'failure'), run(5, 'cancelled'), run(2, '')];
    const r = computeSlo(runs, NOW, 7);
    expect({ total: r.total, failed: r.failed }).toEqual({ total: 1, failed: 0 });
  });

  it('says "no data" instead of 100% when nothing has run', () => {
    expect(computeSlo([], NOW, 7)).toMatchObject({ total: 0, availability: null, status: 'no data' });
  });
});
