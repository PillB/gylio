import type { Budget } from '../../../core/hooks/useDB';

/**
 * Two devices that each start the same month before syncing end up with two budgets for it, and the screen shows
 * one of them. Combining keeps every line: an income line both have counts once (two identical paychecks in one
 * budget stay two), and a category both have keeps the larger planned amount.
 */
const combineIncome = (lists: Budget['income'][]): Budget['income'] => {
  const combined: Budget['income'] = [];
  const counted = new Map<string, number>();
  for (const list of lists) {
    const inThis = new Map<string, number>();
    for (const entry of list) {
      const key = `${entry.source.trim().toLowerCase()}|${entry.amount}`;
      const nth = (inThis.get(key) ?? 0) + 1;
      inThis.set(key, nth);
      if (nth > (counted.get(key) ?? 0)) {
        counted.set(key, nth);
        combined.push({ ...entry });
      }
    }
  }
  return combined;
};

const combineCategories = (lists: Budget['categories'][]): Budget['categories'] => {
  const byName = new Map<string, Budget['categories'][number]>();
  for (const entry of lists.flat()) {
    const key = entry.name.trim().toLowerCase();
    const known = byName.get(key);
    if (!known) byName.set(key, { ...entry });
    else if (entry.plannedAmount > known.plannedAmount) byName.set(key, { ...known, plannedAmount: entry.plannedAmount });
  }
  return [...byName.values()];
};

/** `first` is the budget on screen; its wording and order come first. */
export const combineBudgets = (first: Budget, others: Budget[]): Pick<Budget, 'income' | 'categories'> => {
  const all = [first, ...others];
  return { income: combineIncome(all.map((budget) => budget.income)), categories: combineCategories(all.map((budget) => budget.categories)) };
};
