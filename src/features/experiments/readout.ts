/**
 * readout — what the admin page may say about each A/B test, following docs/billing/AB_TESTING.md:
 * check the split first, read nothing before the planned size, then read once.
 *
 * The planned size is fixed in advance (PLANNED_PER_ARM, or a per-test entry in PLANS), never computed from the
 * data being read, because sizing a test from its own early numbers is a form of peeking. Several variants against
 * one control are compared with a Bonferroni-adjusted threshold, so a three-arm test is not twice as likely to show a
 * false winner as a two-arm one.
 *
 * Exposures arrive counted by session, while a person keeps their variant across sessions. Sessions of one person are
 * not independent, so a p-value over sessions is too small and its verdict would be miscalibrated. Session counts
 * therefore stop at 'plan_reached' with the observed difference and no significance call; the test verdicts run only
 * on counts by assigned person, which the analytics do not collect today.
 */
import { EXPERIMENTS } from './experiments';
import { chiSquareSurvival, sampleRatioMismatch } from './analysis';

export type ExposureRow = { experiment: string; variant: string; exposed: number; trials: number };

export type Verdict = 'no_data' | 'split_off' | 'collecting' | 'plan_reached' | 'no_difference' | 'variant_better' | 'variant_worse';

/** What one exposure row counts: browser sessions, or people (the unit that is assigned a variant). */
export type Unit = 'session' | 'person';

export type Readout = {
  experiment: string;
  verdict: Verdict;
  /** Smallest number of people in any variant, against the planned number per variant. */
  smallestArm: number;
  planned: number;
  /** p-value of the sample ratio check, when it could be run. */
  splitPValue: number | null;
  /** Only once every variant has reached the planned size. */
  leader: { variant: string; control: string; difference: number; pValue: number | null } | null;
};

/** Sessions per variant set in advance; the admin note quotes this number. */
export const PLANNED_PER_ARM = 7600;
/** Per-test plans that differ from PLANNED_PER_ARM, written down before the test starts. */
export const PLANS: Partial<Record<string, number>> = {};
const ALPHA = 0.05;

/** Two-sided test of two proportions with a pooled standard error. Returns 1 when there is nothing to compare. */
export function twoProportionPValue(x1: number, n1: number, x2: number, n2: number): number {
  if (n1 <= 0 || n2 <= 0) return 1;
  const pooled = (x1 + x2) / (n1 + n2);
  const spread = pooled * (1 - pooled) * (1 / n1 + 1 / n2);
  if (spread <= 0) return 1;
  const z = (x2 / n2 - x1 / n1) / Math.sqrt(spread);
  return chiSquareSurvival(z * z, 1);
}

/** Rows of one test in the order the test defines, control first. Unknown tests keep the order they arrived in. */
function armsOf(rows: readonly ExposureRow[], experiment: string): { arms: ExposureRow[]; weights?: readonly number[] } {
  const own = rows.filter((r) => r.experiment === experiment);
  const definition = (EXPERIMENTS as Record<string, { variants: readonly string[]; weights?: readonly number[] }>)[experiment];
  if (!definition) return { arms: own };
  const arms = definition.variants.map((variant) => own.find((r) => r.variant === variant) ?? { experiment, variant, exposed: 0, trials: 0 });
  return { arms, weights: definition.weights };
}

/** The variant furthest from the control, by p-value, with the difference in trial rate. */
function leaderOf(arms: readonly ExposureRow[]): NonNullable<Readout['leader']> {
  const [control, ...rest] = arms;
  const rate = (r: ExposureRow) => r.trials / r.exposed;
  return rest
    .map((r) => ({ variant: r.variant, control: control.variant, difference: rate(r) - rate(control), pValue: twoProportionPValue(control.trials, control.exposed, r.trials, r.exposed) }))
    .reduce((best, next) => (next.pValue < best.pValue ? next : best));
}

function verdictOf(leader: NonNullable<Readout['leader']>, comparisons: number): Verdict {
  if (leader.pValue === null || leader.pValue >= ALPHA / comparisons) return 'no_difference';
  return leader.difference > 0 ? 'variant_better' : 'variant_worse';
}

/** The variant furthest from the control in trial rate, without a test: for session counts. */
function largestDifferenceOf(arms: readonly ExposureRow[]): NonNullable<Readout['leader']> {
  const [control, ...rest] = arms;
  const rate = (r: ExposureRow) => r.trials / r.exposed;
  return rest
    .map((r) => ({ variant: r.variant, control: control.variant, difference: rate(r) - rate(control), pValue: null }))
    .reduce((best, next) => (Math.abs(next.difference) > Math.abs(best.difference) ? next : best));
}

export function readExperiment(rows: readonly ExposureRow[], experiment: string, unit: Unit = 'session'): Readout {
  const { arms, weights } = armsOf(rows, experiment);
  const planned = PLANS[experiment] ?? PLANNED_PER_ARM;
  const smallestArm = arms.length ? Math.min(...arms.map((a) => a.exposed)) : 0;
  const base = { experiment, smallestArm, planned, splitPValue: null, leader: null };
  const total = arms.reduce((sum, a) => sum + a.exposed, 0);
  if (arms.length < 2 || total === 0) return { ...base, verdict: 'no_data' };
  const split = sampleRatioMismatch(arms.map((a) => a.exposed), weights);
  if (split.mismatch) return { ...base, splitPValue: split.pValue, verdict: 'split_off' };
  if (smallestArm < planned) return { ...base, splitPValue: split.pValue, verdict: 'collecting' };
  if (unit === 'session') return { ...base, splitPValue: split.pValue, leader: largestDifferenceOf(arms), verdict: 'plan_reached' };
  const leader = leaderOf(arms);
  return { ...base, splitPValue: split.pValue, leader, verdict: verdictOf(leader, arms.length - 1) };
}

/** One readout per test that has any exposure, in name order. */
export function readExperiments(rows: readonly ExposureRow[], unit: Unit = 'session'): Readout[] {
  return [...new Set(rows.map((r) => r.experiment))].sort().map((name) => readExperiment(rows, name, unit));
}
