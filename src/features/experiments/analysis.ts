/**
 * Experiment design and health checks: the two numbers an A/B test needs before anyone reads a result.
 *
 * - `sampleSizePerArm`: how many people each variant needs to detect a lift in a conversion rate (two-sided
 *   two-proportion z-test, pooled variance under the null). Fix it before starting and do not stop early on a peek
 *   (docs/billing/AB_TESTING.md).
 * - `sampleRatioMismatch`: whether the people who saw each variant match the planned split. A mismatch means
 *   assignment or exposure logging is broken and the result is not to be read, whatever the lift looks like
 *   (Fabijan et al., KDD 2019; threshold p < 0.001 as in Kohavi, Tang and Xu, "Trustworthy Online Controlled Experiments").
 */

/** Inverse of the standard normal CDF (Acklam's rational approximation, relative error below 1.2e-9). */
export function normalQuantile(p: number): number {
  if (!(p > 0 && p < 1)) throw new RangeError(`normalQuantile needs 0 < p < 1, got ${p}`);
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const low = 0.02425;
  const tail = (q: number) =>
    (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  if (p < low) return tail(Math.sqrt(-2 * Math.log(p)));
  if (p > 1 - low) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

export type SampleSizeInput = {
  /** Conversion rate of the control, 0 to 1 exclusive. */
  baseline: number;
  /** Smallest absolute change worth detecting (0.02 means 2 percentage points). Negative values mean a drop. */
  minimumDetectableEffect: number;
  alpha?: number;
  power?: number;
};

function assertSampleInputs(baseline: number, treated: number, effect: number, alpha: number, power: number): void {
  if (!(baseline > 0 && baseline < 1)) throw new RangeError(`baseline must be between 0 and 1, got ${baseline}`);
  if (!(treated > 0 && treated < 1)) throw new RangeError(`baseline + effect must stay between 0 and 1, got ${treated}`);
  if (effect === 0) throw new RangeError('minimumDetectableEffect must not be 0: no sample detects no change');
  if (!(alpha > 0 && alpha < 1) || !(power > 0 && power < 1)) throw new RangeError(`alpha and power must be between 0 and 1, got ${alpha} and ${power}`);
}

/** People needed in each variant. Throws a sentence naming the bad input rather than returning a wrong number. */
export function sampleSizePerArm({ baseline, minimumDetectableEffect, alpha = 0.05, power = 0.8 }: SampleSizeInput): number {
  const treated = baseline + minimumDetectableEffect;
  assertSampleInputs(baseline, treated, minimumDetectableEffect, alpha, power);
  const pooled = (baseline + treated) / 2;
  const zAlpha = normalQuantile(1 - alpha / 2);
  const zPower = normalQuantile(power);
  const spreadNull = Math.sqrt(2 * pooled * (1 - pooled));
  const spreadAlt = Math.sqrt(baseline * (1 - baseline) + treated * (1 - treated));
  return Math.ceil(((zAlpha * spreadNull + zPower * spreadAlt) ** 2) / minimumDetectableEffect ** 2);
}

/** Upper tail of the chi-square distribution: P(X >= x) with `df` degrees of freedom. */
export function chiSquareSurvival(x: number, df: number): number {
  if (x <= 0) return 1;
  return 1 - regularizedLowerGamma(df / 2, x / 2);
}

function logGamma(z: number): number {
  const g = [76.18009172947146, -86.50532032941678, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -5.395239384953e-6];
  let y = z;
  let tmp = z + 5.5;
  tmp -= (z + 0.5) * Math.log(tmp);
  let series = 1.000000000190015;
  for (const coefficient of g) series += coefficient / ++y;
  return -tmp + Math.log((2.5066282746310007 * series) / z);
}

function regularizedLowerGamma(s: number, x: number): number {
  const prefix = Math.exp(-x + s * Math.log(x) - logGamma(s));
  if (x < s + 1) {
    let term = 1 / s;
    let sum = term;
    for (let n = 1; n < 500 && term > sum * 1e-15; n += 1) {
      term *= x / (s + n);
      sum += term;
    }
    return prefix * sum;
  }
  // Continued fraction (modified Lentz) for the upper tail, then complement.
  const tiny = 1e-300;
  let b = x + 1 - s;
  let c = 1 / tiny;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i += 1) {
    const an = -i * (i - s);
    b += 2;
    d = an * d + b;
    d = Math.abs(d) < tiny ? tiny : d;
    c = b + an / c;
    c = Math.abs(c) < tiny ? tiny : c;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-15) break;
  }
  return 1 - prefix * h;
}

export type SrmResult = { chiSquare: number; pValue: number; mismatch: boolean; expected: number[] };

/** Compare the people counted in each variant with the planned weights. `mismatch` means: do not read the result. */
export function sampleRatioMismatch(observed: readonly number[], weights?: readonly number[], threshold = 0.001): SrmResult {
  if (observed.length < 2) throw new RangeError(`need at least two variants, got ${observed.length}`);
  if (observed.some((n) => !Number.isFinite(n) || n < 0)) throw new RangeError(`counts must be finite and not negative, got ${observed.join(',')}`);
  const plan = weights ?? observed.map(() => 1);
  if (plan.length !== observed.length) throw new RangeError(`${observed.length} counts but ${plan.length} weights`);
  const total = observed.reduce((sum, n) => sum + n, 0);
  const weightTotal = plan.reduce((sum, w) => sum + w, 0);
  if (total === 0 || weightTotal <= 0) throw new RangeError('no one was counted, so the split cannot be checked');
  const expected = plan.map((w) => (total * w) / weightTotal);
  const chiSquare = observed.reduce((sum, n, i) => sum + (n - expected[i]) ** 2 / expected[i], 0);
  const pValue = chiSquareSurvival(chiSquare, observed.length - 1);
  return { chiSquare, pValue, mismatch: pValue < threshold, expected };
}
