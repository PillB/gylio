import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { EXPERIMENTS, assignVariant } from './experiments';
import { chiSquareSurvival, normalQuantile, sampleRatioMismatch, sampleSizePerArm } from './analysis';

// Reference values come from published tables, not from running this code: z(0.975) = 1.959964 and the chi-square
// 5% critical values 3.841 (1 df) and 5.991 (2 df) are textbook; 10% -> 12% at 80% power needs 3,841 per arm by the
// pooled two-proportion formula worked by hand (and 3,839 in the G*Power-style unpooled variant, within 0.1%).
describe('normal quantile and chi-square tail match published tables', () => {
  it.each([
    [0.975, 1.959964],
    [0.8, 0.841621],
    [0.5, 0],
    [0.001, -3.090232],
  ])('z(%s) is %s', (p, z) => expect(normalQuantile(p)).toBeCloseTo(z, 5));

  it.each([
    [3.841459, 1, 0.05],
    [5.991465, 2, 0.05],
    [10.827566, 1, 0.001],
    [13.815511, 2, 0.001],
  ])('chi-square %s with %s df has tail %s', (x, df, tail) => expect(chiSquareSurvival(x, df)).toBeCloseTo(tail, 5));
});

describe('sampleSizePerArm', () => {
  it('needs 3,841 per arm to see 10% become 12% at 80% power', () => {
    expect(sampleSizePerArm({ baseline: 0.1, minimumDetectableEffect: 0.02 })).toBe(3841);
  });

  it('fails with a sentence for impossible inputs', () => {
    expect(() => sampleSizePerArm({ baseline: 0.99, minimumDetectableEffect: 0.02 })).toThrow(/between 0 and 1/);
    expect(() => sampleSizePerArm({ baseline: 0.1, minimumDetectableEffect: 0 })).toThrow(/must not be 0/);
  });

  it('asks for more people as the effect shrinks, the power rises or alpha tightens', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.05, max: 0.6, noNaN: true }), fc.double({ min: 0.01, max: 0.2, noNaN: true }), (baseline, effect) => {
        const n = sampleSizePerArm({ baseline, minimumDetectableEffect: effect });
        expect(sampleSizePerArm({ baseline, minimumDetectableEffect: effect / 2 }), `baseline ${baseline}, effect ${effect}`).toBeGreaterThan(n);
        expect(sampleSizePerArm({ baseline, minimumDetectableEffect: effect, power: 0.9 })).toBeGreaterThan(n);
        expect(sampleSizePerArm({ baseline, minimumDetectableEffect: effect, alpha: 0.01 })).toBeGreaterThan(n);
      }),
    );
  });
});

describe('sampleRatioMismatch', () => {
  it('accepts a split that is only noise', () => expect(sampleRatioMismatch([5020, 4980]).mismatch).toBe(false));

  it('flags a 51/49 split at 100,000 people, the classic broken-logging signature', () => {
    const result = sampleRatioMismatch([51000, 49000]);
    expect(result.mismatch, `chi-square ${result.chiSquare}, p ${result.pValue}`).toBe(true);
  });

  it('respects planned weights', () => {
    expect(sampleRatioMismatch([7000, 3000], [7, 3]).mismatch).toBe(false);
    expect(sampleRatioMismatch([5000, 5000], [7, 3]).mismatch).toBe(true);
  });

  it('refuses a check it cannot make', () => {
    expect(() => sampleRatioMismatch([0, 0])).toThrow(/no one was counted/);
    expect(() => sampleRatioMismatch([10, 10], [1])).toThrow(/2 counts but 1 weights/);
  });
});

// The assignment the paywall and tours depend on: stable per person, near the planned split, and itself passing the
// sample-ratio check that production would run on it. Property tests find the inputs a hand-picked list never tries.
describe('assignVariant properties', () => {
  const definitions = Object.entries(EXPERIMENTS);

  it('always returns a declared variant, and the same one on every call', () => {
    fc.assert(
      fc.property(fc.constantFrom(...definitions), fc.string({ minLength: 0, maxLength: 80 }), ([key, definition], unit) => {
        const first = assignVariant(definition, key, unit);
        expect(definition.variants, `${key} / ${JSON.stringify(unit)}`).toContain(first);
        expect(assignVariant(definition, key, unit)).toBe(first);
      }),
    );
  });

  it.each(definitions)('%s: 30,000 random ids split as planned (no sample-ratio mismatch)', (key, definition) => {
    const counts = definition.variants.map(() => 0);
    // Seeded, so a failure reproduces. Random UUIDs are what the app uses; FNV-1a is visibly lopsided on sequential
    // ids (found while writing this test: 14,644/15,356 on a two-way split of 30,000 counters), so ids must stay random.
    for (const id of fc.sample(fc.uuid(), { numRuns: 30000, seed: 20261201 })) {
      counts[(definition.variants as readonly string[]).indexOf(assignVariant(definition, key, id))] += 1;
    }
    const result = sampleRatioMismatch(counts, (definition as { weights?: readonly number[] }).weights);
    expect(result.mismatch, `counts ${counts.join('/')}, p ${result.pValue}`).toBe(false);
  });
});
