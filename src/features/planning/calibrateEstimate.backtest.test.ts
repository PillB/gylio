import { describe, expect, it } from 'vitest';
import { calibrateEstimate, type EstimateSample } from './calibrateEstimate';

/**
 * Backtest against a generative model of the planning fallacy (Buehler, Griffin and Ross 1994; Kahneman and Lovallo 2003):
 * actual = estimate * lognormal(median ratio m, spread s). The truth is known, so the suggestion can be scored: coverage
 * (share of tasks finished within the suggested time) and mean absolute error against the actual minutes.
 * These are simulated people, not measured ones; the real check is the same table computed from the app's own logged tasks.
 */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

function run(median: number, sigma: number, historySize: number, seed: number) {
  const r = rng(seed);
  const draw = (est: number): EstimateSample => ({ estimateMin: est, actualMin: Math.max(1, est * median * Math.exp(sigma * normal(r))) });
  let covered = 0, naiveCovered = 0, bufferCovered = 0, errCal = 0, errNaive = 0, errBuffer = 0;
  const n = 4000;
  for (let i = 0; i < n; i += 1) {
    const history = Array.from({ length: historySize }, () => draw(15 + Math.floor(r() * 6) * 15));
    const task = draw(30);
    const c = calibrateEstimate(30, history).suggestedMin;
    covered += task.actualMin <= c ? 1 : 0;
    naiveCovered += task.actualMin <= 30 ? 1 : 0;
    bufferCovered += task.actualMin <= 40 ? 1 : 0; // fixed 25% buffer, rounded up to 5
    errCal += Math.abs(task.actualMin - c);
    errNaive += Math.abs(task.actualMin - 30);
    errBuffer += Math.abs(task.actualMin - 40);
  }
  return { coverage: covered / n, naiveCoverage: naiveCovered / n, bufferCoverage: bufferCovered / n, maeCal: errCal / n, maeNaive: errNaive / n, maeBuffer: errBuffer / n };
}

describe('calibrateEstimate backtest on simulated planning-fallacy data', () => {
  it('beats the raw estimate and the fixed buffer when people run 1.6x over, with 20 past tasks', () => {
    const o = run(1.6, 0.35, 20, 11);
    expect(o.maeCal).toBeLessThan(o.maeNaive);
    expect(o.maeCal).toBeLessThan(o.maeBuffer);
    expect(o.coverage).toBeGreaterThan(o.bufferCoverage);
  });

  it('covers about half of tasks (it is a median), not the 80% a deadline would want', () => {
    const o = run(1.6, 0.35, 20, 12);
    expect(o.coverage).toBeGreaterThan(0.4);
    expect(o.coverage).toBeLessThan(0.62);
  });

  it('does not make accurate estimators worse than the raw estimate by more than the rounding and the clamp', () => {
    const o = run(1.0, 0.25, 20, 13);
    expect(o.maeCal).toBeLessThan(o.maeNaive * 1.25);
  });

  it('with fewer than five tasks it uses the fixed buffer, so it equals the buffer baseline', () => {
    const a = run(1.6, 0.35, 3, 14);
    expect(a.maeCal).toBeCloseTo(a.maeBuffer, 5);
  });
});
