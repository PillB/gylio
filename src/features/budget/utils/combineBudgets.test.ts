import { describe, expect, it } from 'vitest';
import type { Budget } from '../../../core/hooks/useDB';
import { combineBudgets } from './combineBudgets';

const budget = (id: number, income: [string, number][], categories: [string, number][]): Budget => ({
  id,
  month: '2026-12',
  createdAt: null,
  income: income.map(([source, amount]) => ({ source, amount })),
  categories: categories.map(([name, plannedAmount]) => ({ name, type: 'NEED' as const, plannedAmount })),
});

describe('combining two budgets for the same month', () => {
  it('keeps every income and category, counting a line both devices entered once', () => {
    const merged = combineBudgets(budget(1, [['Job', 3000]], [['Food', 400]]), [budget(2, [['job ', 3000], ['Side work', 500]], [['food', 450], ['Rent', 900]])]);
    expect(merged.income).toEqual([{ source: 'Job', amount: 3000 }, { source: 'Side work', amount: 500 }]);
    expect(merged.categories.map((c) => [c.name, c.plannedAmount])).toEqual([['Food', 450], ['Rent', 900]]);
  });

  it('keeps two identical paychecks entered in the same budget', () => {
    const merged = combineBudgets(budget(1, [['Pay', 100], ['Pay', 100]], []), [budget(2, [['Pay', 100]], [])]);
    expect(merged.income).toHaveLength(2);
  });
});
