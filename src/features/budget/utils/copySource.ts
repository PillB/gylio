import type { Budget } from '../../../core/hooks/useDB';
import { validateMonth } from './budgetValidation';

const isEmpty = (budget: Budget) => budget.income.length === 0 && budget.categories.length === 0;

/**
 * The budget to copy into `month`: the latest earlier one with anything in it, and only while `month` has nothing
 * of its own, so a copy never adds to or replaces what the person already entered.
 */
export const copySource = (budgets: Budget[], month: string): Budget | null => {
  const target = month.trim();
  if (validateMonth(target, (key: string) => key)) return null;
  const own = budgets.find((budget) => budget.month === target);
  if (own && !isEmpty(own)) return null;
  const earlier = budgets.filter((budget) => budget.month < target && !isEmpty(budget));
  return earlier.sort((a, b) => b.month.localeCompare(a.month))[0] ?? null;
};
