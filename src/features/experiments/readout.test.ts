import { describe, expect, it } from 'vitest';
import { PLANNED_PER_ARM, PLANS, readExperiment, readExperiments, twoProportionPValue, type ExposureRow } from './readout';

const row = (experiment: string, variant: string, exposed: number, trials: number): ExposureRow => ({ experiment, variant, exposed, trials });

describe('twoProportionPValue', () => {
  // Reference values from the normal tail, erfc(|z| / sqrt 2), computed outside this code.
  it.each([
    [100, 1000, 130, 1000, 0.035488],
    [800, 8000, 900, 8000, 0.010304],
    [800, 8000, 820, 8000, 0.600176],
    [800, 8000, 700, 8000, 0.006683],
  ])('%i/%i against %i/%i gives p = %f', (x1, n1, x2, n2, expected) => {
    expect(twoProportionPValue(x1, n1, x2, n2)).toBeCloseTo(expected, 5);
  });

  it('returns 1 when a group is empty or nobody converted anywhere', () => {
    expect(twoProportionPValue(0, 0, 5, 10)).toBe(1);
    expect(twoProportionPValue(0, 100, 0, 100)).toBe(1);
  });
});

describe('readExperiment', () => {
  const n = PLANNED_PER_ARM;

  it('says there is nothing to read when no one was exposed', () => {
    expect(readExperiment([], 'trial_cta_copy').verdict).toBe('no_data');
  });

  it('flags a split that is off before anything else, even at full size', () => {
    const result = readExperiment([row('tour_length', 'overview9', n + 1000, 900), row('tour_length', 'overview5', n, 700)], 'tour_length');
    expect(result.verdict).toBe('split_off');
    expect(result.splitPValue).toBeLessThan(0.001);
    expect(result.leader).toBeNull();
  });

  it('treats a defined variant with no exposures as a broken split, not as missing data', () => {
    expect(readExperiment([row('trial_cta_copy', 'start_trial', 5000, 400)], 'trial_cta_copy').verdict).toBe('split_off');
  });

  it('keeps the comparison hidden until every variant reaches the planned size', () => {
    const result = readExperiment([row('trial_cta_copy', 'start_trial', n, 800), row('trial_cta_copy', 'try_free_no_card', n - 1, 1200)], 'trial_cta_copy');
    expect(result).toMatchObject({ verdict: 'collecting', smallestArm: n - 1, planned: n, leader: null });
  });

  // Exposures counted by session: one person's sessions are not independent, so no significance call is made.
  it('on session counts, stops at the planned size with the largest difference and no p-value, however large', () => {
    const rows = [
      row('routine_free_limit', 'three', 8000, 400),
      row('routine_free_limit', 'three_plus_surprise', 8000, 1600),
      row('routine_free_limit', 'five', 8000, 500),
    ];
    const result = readExperiment(rows, 'routine_free_limit');
    expect(result.verdict).toBe('plan_reached');
    expect(result.leader).toMatchObject({ variant: 'three_plus_surprise', control: 'three', pValue: null });
    expect(result.leader?.difference).toBeCloseTo(0.15, 6);
    expect(readExperiments(rows).map((r) => r.verdict)).toEqual(['plan_reached']);
    expect(readExperiments(rows, 'person').map((r) => r.verdict)).toEqual(['variant_better']);
  });

  it('names the better variant against the control once both are at size', () => {
    const result = readExperiment([row('trial_cta_copy', 'try_free_no_card', 8000, 900), row('trial_cta_copy', 'start_trial', 8000, 800)], 'trial_cta_copy', 'person');
    expect(result.verdict).toBe('variant_better');
    expect(result.leader).toMatchObject({ variant: 'try_free_no_card', control: 'start_trial' });
    expect(result.leader?.difference).toBeCloseTo(0.0125, 6);
  });

  it('reports a worse variant and a non-difference as such', () => {
    const worse = readExperiment([row('trial_cta_copy', 'start_trial', 8000, 800), row('trial_cta_copy', 'try_free_no_card', 8000, 700)], 'trial_cta_copy', 'person');
    const same = readExperiment([row('trial_cta_copy', 'start_trial', 8000, 800), row('trial_cta_copy', 'try_free_no_card', 8000, 820)], 'trial_cta_copy', 'person');
    expect(worse.verdict).toBe('variant_worse');
    expect(same.verdict).toBe('no_difference');
  });

  it('raises the bar for each extra variant, so p = 0.039 wins with two arms but not with three', () => {
    const two = readExperiment([row('budget_quick_add', 'none', 8000, 800), row('budget_quick_add', 'top', 8000, 880)], 'budget_quick_add', 'person');
    const three = readExperiment([
      row('routine_free_limit', 'three', 8000, 800),
      row('routine_free_limit', 'three_plus_surprise', 8000, 880),
      row('routine_free_limit', 'five', 8000, 820),
    ], 'routine_free_limit', 'person');
    expect(two.leader?.pValue).toBeCloseTo(0.0391, 3);
    expect(two.verdict).toBe('variant_better');
    expect(three.leader?.variant).toBe('three_plus_surprise');
    expect(three.verdict).toBe('no_difference');
  });

  it('uses a per-test plan when one is written down', () => {
    PLANS.calendar_default_phone = 500;
    try {
      const result = readExperiment([row('calendar_default_phone', 'day', 600, 60), row('calendar_default_phone', 'week', 600, 61)], 'calendar_default_phone', 'person');
      expect(result).toMatchObject({ planned: 500, verdict: 'no_difference' });
    } finally {
      delete PLANS.calendar_default_phone;
    }
  });
});

describe('readExperiments', () => {
  it('reads each test once, in name order, including tests the app no longer defines', () => {
    const rows = [row('zeta_old', 'a', 10, 1), row('zeta_old', 'b', 10, 2), row('trial_cta_copy', 'start_trial', 10, 1), row('trial_cta_copy', 'try_free_no_card', 10, 1)];
    expect(readExperiments(rows).map((r) => [r.experiment, r.verdict])).toEqual([['trial_cta_copy', 'collecting'], ['zeta_old', 'collecting']]);
  });
});
