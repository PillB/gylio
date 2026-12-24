import { describe, expect, it, vi } from 'vitest';
import { localDateKey } from '../../../core/utils/dateKey';
import {
  withCheckup,
  latestTransactionDate,
  actualByCategory,
  actualByType,
  buildSpendingBars,
  categoryProgress,
  plannedByType,
  sumIncome,
  sumPlanned,
  transactionsForMonth,
  type BudgetCategory,
} from './budgetTotals';

const categories: BudgetCategory[] = [
  { name: 'Rent', type: 'NEED', plannedAmount: 1000 },
  { name: 'Food', type: 'NEED', plannedAmount: 400 },
  { name: 'Games', type: 'WANT', plannedAmount: 100 },
];

const transactions = [
  { budgetMonth: '2026-09', categoryName: 'Rent', amount: 1000 },
  { budgetMonth: '2026-09', categoryName: 'Food', amount: 120 },
  { budgetMonth: '2026-09', categoryName: 'Food', amount: 30 },
  { budgetMonth: '2026-09', categoryName: 'Deleted category', amount: 75 },
  { budgetMonth: '2026-08', categoryName: 'Games', amount: 60 },
];

describe('budget totals', () => {
  it('sums income and planned amounts for the zero-based remainder', () => {
    expect(sumIncome([{ source: 'a', amount: 1500 }, { source: 'b', amount: 250 }])).toBe(1750);
    expect(sumPlanned(categories)).toBe(1500);
  });

  it('groups planned amounts by category type', () => {
    expect(plannedByType(categories)).toEqual({ NEED: 1400, WANT: 100, GOAL: 0, DEBT: 0 });
  });

  it('adds up repeated spending per category', () => {
    expect(actualByCategory(transactions).get('Food')).toBe(150);
  });

  it('ignores spending on categories that are not in the budget', () => {
    expect(actualByType(categories, transactionsForMonth(transactions, '2026-09'))).toEqual({
      NEED: 1150,
      WANT: 0,
      GOAL: 0,
      DEBT: 0,
    });
  });

  it('builds chart bars from the given month only', () => {
    const bars = buildSpendingBars(categories, transactionsForMonth(transactions, '2026-09'));
    expect(bars.find((bar) => bar.type === 'WANT')).toEqual({ type: 'WANT', planned: 100, actual: 0 });
    expect(bars.map((bar) => bar.type)).toEqual(['NEED', 'WANT', 'GOAL', 'DEBT']);
  });
});

describe('categoryProgress', () => {
  it('warns from 80% of the plan and flags anything above it as over', () => {
    expect(categoryProgress(100, 79).status).toBe('ok');
    expect(categoryProgress(100, 80).status).toBe('warning');
    expect(categoryProgress(100, 100).status).toBe('warning');
    expect(categoryProgress(100, 101)).toEqual({ spent: 101, ratio: 1, status: 'over' });
  });

  it('treats any spending against a zero plan as over budget', () => {
    expect(categoryProgress(0, 0)).toEqual({ spent: 0, ratio: 0, status: 'ok' });
    expect(categoryProgress(0, 5).status).toBe('over');
  });
});

describe('latestTransactionDate', () => {
  it('picks the newest valid date and skips missing or invalid ones', () => {
    const latest = latestTransactionDate([{ date: '2026-09-02' }, { date: null }, { date: 'soon' }, { date: '2026-09-20' }]);
    expect(latest && localDateKey(latest)).toBe('2026-09-20');
  });

  it('is null when nothing has a usable date', () => {
    expect(latestTransactionDate([{ date: '' }, {}])).toBeNull();
  });

  it('keeps a date-only transaction on the selected calendar day west of UTC', () => {
    // Date-only strings represent a budget calendar date, not an instant at UTC midnight.
    // In Peru, new Date('2026-11-06') would otherwise display as 5 November.
    vi.stubEnv('TZ', 'America/Lima');
    try {
      const selected = latestTransactionDate([{ date: '2026-11-06' }]);
      expect(selected?.getFullYear()).toBe(2026);
      expect(selected?.getMonth()).toBe(10);
      expect(selected?.getDate()).toBe(6);
      expect(latestTransactionDate([{ date: '2026-02-30' }])).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('withCheckup', () => {
  const takeHome = { source: 'Monthly take-home', amount: 3000 };
  const suggested = [
    { name: 'Rent', type: 'NEED' as const, plannedAmount: 900 },
    { name: 'Savings', type: 'GOAL' as const, plannedAmount: 300 },
  ];

  it('gives the same budget when the check-up is applied twice', () => {
    const once = withCheckup({ income: [], categories: [] }, takeHome, suggested);
    expect(withCheckup(once, takeHome, suggested)).toEqual(once);
    expect(once).toEqual({ income: [takeHome], categories: suggested });
  });

  it('updates the planned amount of a category the person has, keeping its type, and leaves the rest alone', () => {
    const budget = {
      income: [{ source: 'Side job', amount: 200 }],
      categories: [
        { name: ' rent ', type: 'DEBT' as const, plannedAmount: 850 },
        { name: 'Books', type: 'WANT' as const, plannedAmount: 40 },
      ],
    };
    expect(withCheckup(budget, takeHome, suggested)).toEqual({
      income: [{ source: 'Side job', amount: 200 }, takeHome],
      categories: [
        { name: ' rent ', type: 'DEBT', plannedAmount: 900 },
        { name: 'Books', type: 'WANT', plannedAmount: 40 },
        { name: 'Savings', type: 'GOAL', plannedAmount: 300 },
      ],
    });
  });
});

describe('adding money', () => {
  const planned = (amount: number) => ({ name: `c${amount}`, type: 'NEED' as const, plannedAmount: amount });

  it('gives exactly the total of amounts that do not add exactly in floating point', () => {
    expect(sumPlanned([planned(33.4), planned(33.3), planned(33.3)])).toBe(100);
  });

  it('does not call a category over its plan when it is exactly spent', () => {
    const spent = actualByCategory([0.1, 0.2].map((amount) => ({ budgetMonth: '2026-10', categoryName: 'Bus', amount })));
    expect(categoryProgress(0.3, spent.get('Bus') ?? 0).status).toBe('warning');
  });
});
