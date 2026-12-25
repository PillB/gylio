import { describe, expect, it } from 'vitest';
import { STARTER_ENTRIES, starterAmounts } from './starterPlan';

const cents = (amounts: Record<string, number>) => Object.values(amounts).reduce((sum, amount) => sum + Math.round(amount * 100), 0);

describe('starterAmounts', () => {
  it('keeps the example amounts while no income is known', () => {
    expect(starterAmounts(0)).toMatchObject({ housing: 800, food: 300, savings: 200 });
    expect(starterAmounts(Number.NaN)).toEqual(starterAmounts(0));
    expect(starterAmounts(-50)).toEqual(starterAmounts(0));
  });

  it('follows the income, in tens, and puts what rounding leaves into Savings', () => {
    // 3000 / 1850 of each example amount: 1297.29, 486.48, 243.24, 162.16 (x3), 324.32.
    expect(starterAmounts(3000)).toEqual({
      housing: 1290, food: 480, transport: 240, health: 160, entertainment: 160, dining: 160, savings: 350, emergency: 160,
    });
  });

  it.each([1, 7.77, 99.99, 100, 850, 999.5, 1000, 1850, 2345.67, 3000, 12_500, 1_000_000])(
    'adds up to an income of %d exactly, with nothing negative',
    (income) => {
      const amounts = starterAmounts(income);
      expect(cents(amounts)).toBe(Math.round(income * 100));
      expect(Object.values(amounts).every((amount) => amount >= 0), JSON.stringify(amounts)).toBe(true);
      expect(Object.keys(amounts)).toEqual(STARTER_ENTRIES.map((entry) => entry.key));
    },
  );

  it('never plans more than a small income, which the fixed amounts did', () => {
    const { housing } = starterAmounts(850);
    expect(housing).toBe(367);
  });
});
