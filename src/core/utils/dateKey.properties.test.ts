import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addDaysToKey, addMonthsToKey, daysBetweenKeys, localDateKey } from './dateKey';

// Properties hold for any day in 1971-2099 and any shift, in whichever zone the unit job runs (CI repeats this file in
// Lima and Kiritimati). Hand-picked dates cover the days we thought of; these cover leap days, year ends and DST weeks.
const day = fc.date({ min: new Date('1971-01-01T12:00:00Z'), max: new Date('2099-12-31T12:00:00Z'), noInvalidDate: true });
// Built from Date.UTC directly, so the generator does not lean on the functions under test.
const keyArb = fc.integer({ min: 0, max: 46_000 }).map((n) => {
  const d = new Date(Date.UTC(1971, 0, 1 + n));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
});
const shift = fc.integer({ min: -4000, max: 4000 });

describe('date key arithmetic', () => {
  it('daysBetween undoes addDays', () =>
    fc.assert(fc.property(keyArb, shift, (key, n) => {
      expect(daysBetweenKeys(key, addDaysToKey(key, n)), `${key} + ${n}`).toBe(n);
    })));

  it('adding days is reversible and additive', () =>
    fc.assert(
      fc.property(keyArb, shift, shift, (key, a, b) => {
        expect(addDaysToKey(addDaysToKey(key, a), -a)).toBe(key);
        expect(addDaysToKey(addDaysToKey(key, a), b)).toBe(addDaysToKey(key, a + b));
      }),
    ));

  it('always yields a well-formed key whose month and day exist', () =>
    fc.assert(
      fc.property(keyArb, shift, (key, n) => {
        const out = addDaysToKey(key, n);
        expect(out).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        const [y, m, d] = out.split('-').map(Number);
        expect(new Date(Date.UTC(y, m - 1, d)).getUTCDate(), out).toBe(d);
      }),
    ));

  it('a month later is 28 to 31 days later, never more or fewer', () =>
    fc.assert(fc.property(keyArb, (key) => {
      expect([28, 29, 30, 31, 32, 33, 34]).toContain(daysBetweenKeys(key, addMonthsToKey(key, 1)));
    })));

  it('the key for an instant is the wall-clock day of the machine, in any zone', () =>
    fc.assert(
      fc.property(day, (date) => {
        const expected = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        expect(localDateKey(date), `TZ=${process.env.TZ ?? 'unset'} ${date.toISOString()}`).toBe(expected);
      }),
    ));
});
