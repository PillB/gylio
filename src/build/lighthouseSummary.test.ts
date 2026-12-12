import { describe, expect, it } from 'vitest';
import { median, summarize, toMarkdown, valueOf } from '../../scripts/lighthouse-summary.mjs';

// Cut down to the fields lighthouse-summary reads from a Lighthouse JSON report.
const run = (performance: number, lcp: number, cls: number) => ({
  categories: { performance: { score: performance } },
  audits: { 'largest-contentful-paint': { numericValue: lcp }, 'cumulative-layout-shift': { numericValue: cls } },
});

describe('lighthouse summary', () => {
  it('takes the middle run, and the mean of the two middle runs for an even count', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  it('reads a category as its score and an audit as its numeric value', () => {
    const report = run(0.97, 1800, 0.02);
    expect(valueOf(report, 'categories:performance')).toBe(0.97);
    expect(valueOf(report, 'largest-contentful-paint')).toBe(1800);
    expect(valueOf(report, 'total-blocking-time')).toBeNull();
  });

  it('judges a score from below and a time from above, by the median, not the best run', () => {
    const reports = [run(0.99, 1200, 0.01), run(0.85, 2700, 0.01), run(0.88, 2600, 0.2)];
    const rows = summarize(reports, {
      'categories:performance': ['error', { minScore: 0.9 }],
      'largest-contentful-paint': ['error', { maxNumericValue: 2500 }],
      'cumulative-layout-shift': ['warn', { maxNumericValue: 0.1 }],
    });
    expect(rows).toEqual([
      { key: 'categories:performance', level: 'error', runs: 3, median: 0.88, limit: 0.9, inside: false },
      { key: 'largest-contentful-paint', level: 'error', runs: 3, median: 2600, limit: 2500, inside: false },
      { key: 'cumulative-layout-shift', level: 'warn', runs: 3, median: 0.01, limit: 0.1, inside: true },
    ]);
  });

  it('marks a budget with no measurement as outside, so a missing audit is not read as a pass', () => {
    const [row] = summarize([run(0.9, 1000, 0)], { 'total-blocking-time': ['error', { maxNumericValue: 200 }] });
    expect(row).toMatchObject({ runs: 0, median: null, inside: false });
    expect(toMarkdown([row])).toContain('| total-blocking-time | error | 0 | none | 200 | NO |');
  });
});
