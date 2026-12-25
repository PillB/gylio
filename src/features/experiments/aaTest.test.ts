import { describe, expect, it } from 'vitest';
import { EXPERIMENTS, assignVariant } from './experiments';
import { assignVariant as assignPlanning } from '../planning/experiment';
import { chiSquareSurvival, sampleRatioMismatch } from './analysis';

/**
 * A/A checks: with no real difference between arms, the machinery must find none. Install ids look like real ones
 * (random hex), not a counter, because a counter would flatter a weak hash.
 */
function ids(n: number, seed: number): string[] {
  let s = seed >>> 0;
  const next = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0);
  return Array.from({ length: n }, () => `${next().toString(16)}${next().toString(16)}-${next().toString(16)}`);
}

describe('assignment is uniform (A/A)', () => {
  const people = ids(60000, 7);
  for (const [name, def] of Object.entries(EXPERIMENTS)) {
    it(`${name}: every arm gets its planned share, by the chi-square test at p < 0.001`, () => {
      const counts = def.variants.map(() => 0);
      for (const id of people) counts[def.variants.indexOf(assignVariant(def, name, id) as never)] += 1;
      const r = sampleRatioMismatch(counts, 'weights' in def ? (def as { weights: number[] }).weights : undefined);
      expect(r.mismatch, `counts ${counts.join('/')} p=${r.pValue}`).toBe(false);
    });
  }

  it('the Plan-day assignment is uniform too', () => {
    const arms = ['cap', 'cap-with-nudge'] as const;
    const counts = [0, 0];
    for (const id of people) counts[arms.indexOf(assignPlanning(id, 'plan-day-v1', arms))] += 1;
    expect(sampleRatioMismatch(counts).mismatch, counts.join('/')).toBe(false);
  });

  it('arms of different experiments are independent (a person in arm A of one is not predictably in arm A of another)', () => {
    const a = EXPERIMENTS.tour_length, b = EXPERIMENTS.calendar_default_phone;
    const cells = [0, 0, 0, 0];
    for (const id of people) {
      cells[a.variants.indexOf(assignVariant(a, 'tour_length', id) as never) * 2 + b.variants.indexOf(assignVariant(b, 'calendar_default_phone', id) as never)] += 1;
    }
    expect(sampleRatioMismatch(cells).mismatch, cells.join('/')).toBe(false);
  });
});

describe('the sample-ratio check has the false-alarm rate it claims', () => {
  it('flags about 0.1% of true 50/50 experiments (p < 0.001), not 5% and not 0%', () => {
    let s = 99;
    const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    let flagged = 0;
    const trials = 6000;
    for (let t = 0; t < trials; t += 1) {
      let a = 0;
      for (let i = 0; i < 2000; i += 1) a += rnd() < 0.5 ? 1 : 0;
      if (sampleRatioMismatch([a, 2000 - a]).mismatch) flagged += 1;
    }
    // Expected 6 flags in 6,000 tests (Poisson, mean 6): at most 36 (0.6%) and at least 2 (P(X <= 1) is about 1.7%),
    // so a check made far too conservative (p < 0.000001) fails the lower bound. The seed is fixed, so the run is repeatable.
    expect(flagged).toBeLessThanOrEqual(36);
    expect(flagged).toBeGreaterThanOrEqual(2);
  });

  it('chi-square tail matches published table values', () => {
    expect(chiSquareSurvival(3.841, 1)).toBeCloseTo(0.05, 3);
    expect(chiSquareSurvival(10.828, 1)).toBeCloseTo(0.001, 4);
    expect(chiSquareSurvival(5.991, 2)).toBeCloseTo(0.05, 3);
  });
});
