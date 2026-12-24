export type CategoryType = 'NEED' | 'WANT' | 'GOAL' | 'DEBT';

export const CATEGORY_TYPES: CategoryType[] = ['NEED', 'WANT', 'GOAL', 'DEBT'];

export type BudgetCategory = { name: string; type: CategoryType; plannedAmount: number };
export type BudgetIncome = { source: string; amount: number };
export type BudgetTransaction = { budgetMonth: string; categoryName: string; amount: number };

export type TypeTotals = Record<CategoryType, number>;

const emptyTotals = (): TypeTotals => ({ NEED: 0, WANT: 0, GOAL: 0, DEBT: 0 });

/**
 * Money is added as floating point and rounded back to cents. Without this, 33.40 + 33.30 + 33.30 fell a hair short
 * of 100 (a plan that balances showed as not balanced), and 0.10 + 0.20 read as over a 0.30 plan.
 */
export const inCents = (amount: number): number => Math.round(amount * 100) / 100;

export const sumIncome = (income: BudgetIncome[]): number =>
  inCents(income.reduce((sum, entry) => sum + entry.amount, 0));

export const sumPlanned = (categories: BudgetCategory[]): number =>
  inCents(categories.reduce((sum, entry) => sum + entry.plannedAmount, 0));

/** Income not yet given to a category. Zero when the plan balances. */
export const remainingToPlan = (income: BudgetIncome[], categories: BudgetCategory[]): number =>
  inCents(sumIncome(income) - sumPlanned(categories));

/** Two category or income names that a person would read as the same one. */
export const sameName = (a: string, b: string): boolean => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/**
 * A budget after the check-up: its take-home line and its suggested categories replace the ones with the same name
 * and are added otherwise. Appending them again doubled the income and every category each time it was run.
 * A category the person already has keeps its type.
 */
export const withCheckup = (
  budget: { income: BudgetIncome[]; categories: BudgetCategory[] },
  income: BudgetIncome,
  suggested: BudgetCategory[],
): { income: BudgetIncome[]; categories: BudgetCategory[] } => {
  const kept = budget.categories.map((category) => {
    const match = suggested.find((entry) => sameName(entry.name, category.name));
    return match ? { ...category, plannedAmount: match.plannedAmount } : category;
  });
  const added = suggested.filter((entry) => !budget.categories.some((category) => sameName(category.name, entry.name)));
  return {
    income: [...budget.income.filter((entry) => !sameName(entry.source, income.source)), income],
    categories: [...kept, ...added],
  };
};

export const transactionsForMonth = <T extends BudgetTransaction>(transactions: T[], month: string): T[] =>
  transactions.filter((transaction) => transaction.budgetMonth === month);

export const plannedByType = (categories: BudgetCategory[]): TypeTotals =>
  categories.reduce((totals, category) => {
    totals[category.type] = inCents(totals[category.type] + category.plannedAmount);
    return totals;
  }, emptyTotals());

export const actualByCategory = (transactions: BudgetTransaction[]): Map<string, number> =>
  transactions.reduce(
    (map, transaction) => map.set(transaction.categoryName, inCents((map.get(transaction.categoryName) ?? 0) + transaction.amount)),
    new Map<string, number>()
  );

/** Spending per type; transactions whose category is not in the budget are ignored. */
export const actualByType = (categories: BudgetCategory[], transactions: BudgetTransaction[]): TypeTotals => {
  const typeByName = new Map(categories.map((category) => [category.name, category.type]));
  return transactions.reduce((totals, transaction) => {
    const type = typeByName.get(transaction.categoryName);
    if (type) totals[type] = inCents(totals[type] + transaction.amount);
    return totals;
  }, emptyTotals());
};

export type SpendingStatus = 'ok' | 'warning' | 'over';

export type CategoryProgress = { spent: number; ratio: number; status: SpendingStatus };

/** Share of the plan already spent (capped at 1) and its traffic-light status (80% warns). */
export const categoryProgress = (plannedAmount: number, spent: number): CategoryProgress => {
  const ratio = plannedAmount > 0 ? Math.min(spent / plannedAmount, 1) : 0;
  if (spent > plannedAmount) return { spent, ratio, status: 'over' };
  return { spent, ratio, status: ratio >= 0.8 ? 'warning' : 'ok' };
};

export type SpendingBar = { type: CategoryType; planned: number; actual: number };

/** Planned vs actual per category type for one month's transactions. */
export const buildSpendingBars = (
  categories: BudgetCategory[],
  monthTransactions: BudgetTransaction[]
): SpendingBar[] => {
  const planned = plannedByType(categories);
  const actual = actualByType(categories, monthTransactions);
  return CATEGORY_TYPES.map((type) => ({ type, planned: planned[type], actual: actual[type] }));
};

/** A calendar-date-only value is local, whereas an ISO timestamp names an instant. */
const transactionTime = (raw: string): number => {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!parts) return new Date(raw).getTime();
  // Date('YYYY-MM-DD') means UTC midnight, which is the *previous* day in Peru.
  // Local noon also avoids most daylight-saving gaps around midnight.
  const local = new Date(`${raw}T12:00:00`);
  return local.getFullYear() === Number(parts[1])
    && local.getMonth() + 1 === Number(parts[2])
    && local.getDate() === Number(parts[3])
    ? local.getTime()
    : Number.NaN;
};

/** The most recent valid transaction date, or null when none has one. */
export const latestTransactionDate = (transactions: { date?: string | null }[]): Date | null => {
  const times = transactions
    .map((entry) => (entry.date ? transactionTime(entry.date) : Number.NaN))
    .filter((time) => !Number.isNaN(time));
  return times.length ? new Date(Math.max(...times)) : null;
};
