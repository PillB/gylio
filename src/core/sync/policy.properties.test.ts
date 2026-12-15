import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SYNC_LIMITS, backoffMs, classify, classifyNetworkFailure, parseRetryAfterMs, serverWaitUntil } from './policy';

const unit = fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true });
const now = fc.integer({ min: 1_700_000_000_000, max: 2_000_000_000_000 });
const failures = fc.integer({ min: 0, max: 60 });
const status = fc.integer({ min: 100, max: 599 });
const header = fc.option(fc.oneof(fc.nat({ max: 10_000_000 }).map(String), fc.string(), fc.constant('0')), { nil: null });
const body = fc.oneof(fc.constant(null), fc.string(), fc.array(fc.nat()), fc.record({ error: fc.record({ code: fc.string(), message: fc.string() }) }, { requiredKeys: [] }));

describe('retry policy over generated inputs', () => {
  it('a failure wait stays between half a step and the cap, whatever the failure count', () =>
    fc.assert(fc.property(failures, unit, (n, r) => {
      const wait = backoffMs(n, () => r);
      expect(wait, `failures=${n} random=${r}`).toBeGreaterThanOrEqual(Math.round(Math.min(SYNC_LIMITS.backoffCapMs, SYNC_LIMITS.backoffBaseMs * 2 ** Math.max(0, n - 1)) / 2));
      expect(wait, `failures=${n} random=${r}`).toBeLessThanOrEqual(SYNC_LIMITS.backoffCapMs);
    })));

  it('the waiting time never shrinks as failures pile up when the dice are fixed', () =>
    fc.assert(fc.property(failures, unit, (n, r) => {
      expect(backoffMs(n + 1, () => r), `failures=${n} random=${r}`).toBeGreaterThanOrEqual(backoffMs(n, () => r));
    })));

  it('a wait the server names is never shorter than the floor or longer than the ceiling plus its spread', () =>
    fc.assert(fc.property(fc.integer({ min: -1_000_000, max: 10_000_000_000 }), now, unit, (ask, nowMs, r) => {
      const at = serverWaitUntil(ask, { nowMs, random: () => r });
      expect(at - nowMs, `ask=${ask}`).toBeGreaterThanOrEqual(SYNC_LIMITS.minPauseMs);
      expect(at - nowMs, `ask=${ask}`).toBeLessThanOrEqual(SYNC_LIMITS.maxPauseMs + SYNC_LIMITS.resumeSpreadCapMs);
    })));

  it('Retry-After is never negative and garbage never becomes a wait', () =>
    fc.assert(fc.property(header, now, (h, nowMs) => {
      const ms = parseRetryAfterMs(h, nowMs);
      if (ms !== null) expect(ms, `header=${JSON.stringify(h)}`).toBeGreaterThanOrEqual(0);
      if (h !== null && !/^\s*\d+\s*$/.test(h) && !/GMT/.test(h)) expect(ms, `header=${JSON.stringify(h)}`).toBeNull();
    })));

  it('an HTTP date gives the time left, and zero once it has passed', () =>
    fc.assert(fc.property(now, fc.integer({ min: -3_600_000, max: 3_600_000 }), (nowMs, offsetSeconds) => {
      const at = Math.floor(nowMs / 1000) * 1000 + offsetSeconds * 1000;
      const ms = parseRetryAfterMs(new Date(at).toUTCString(), nowMs);
      expect(ms, `date ${new Date(at).toUTCString()} now ${nowMs}`).toBe(Math.max(0, at - nowMs));
    })));

  it('any answer at all yields a verdict, and a pause always lies in the future', () =>
    fc.assert(fc.property(status, header, fc.option(fc.string(), { nil: null }), body, now, unit, failures, (s, ra, usage, b, nowMs, r, n) => {
      const v = classify({ status: s, retryAfter: ra, usage, body: b }, { nowMs, random: () => r }, n);
      const ctx = `status=${s} retryAfter=${JSON.stringify(ra)} failures=${n}`;
      if (v.kind === 'pause') expect(v.retryAt, ctx).toBeGreaterThan(nowMs);
    })));

  it('only a 2xx is ok', () =>
    fc.assert(fc.property(status, header, body, now, failures, (s, ra, b, nowMs, n) => {
      const v = classify({ status: s, retryAfter: ra, usage: null, body: b }, { nowMs, random: () => 0.5 }, n);
      expect(v.kind === 'ok', `status=${s}`).toBe(s >= 200 && s < 300);
    })));

  it('a dropped connection backs off and counts as a failure', () =>
    fc.assert(fc.property(now, unit, failures, (nowMs, r, n) => {
      const v = classifyNetworkFailure({ nowMs, random: () => r }, n);
      expect(v).toMatchObject({ kind: 'pause', reason: 'offline', failure: true });
      if (v.kind === 'pause') expect(v.retryAt, `failures=${n}`).toBeGreaterThan(nowMs);
    })));
});
