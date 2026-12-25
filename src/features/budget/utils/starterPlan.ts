import { inCents, type BudgetCategory } from './budgetTotals';

type StarterEntry = { key: string; fallback: string; type: BudgetCategory['type']; plannedAmount: number };

/** The example split, in the amounts shown when no income has been entered. Only the proportions matter otherwise. */
export const STARTER_ENTRIES: StarterEntry[] = [
  { key: 'housing', fallback: 'Housing', type: 'NEED', plannedAmount: 800 },
  { key: 'food', fallback: 'Food & Groceries', type: 'NEED', plannedAmount: 300 },
  { key: 'transport', fallback: 'Transport', type: 'NEED', plannedAmount: 150 },
  { key: 'health', fallback: 'Health', type: 'NEED', plannedAmount: 100 },
  { key: 'entertainment', fallback: 'Entertainment', type: 'WANT', plannedAmount: 100 },
  { key: 'dining', fallback: 'Dining Out', type: 'WANT', plannedAmount: 100 },
  { key: 'savings', fallback: 'Savings', type: 'GOAL', plannedAmount: 200 },
  { key: 'emergency', fallback: 'Emergency Fund', type: 'GOAL', plannedAmount: 100 },
];

/** Where the few units lost to rounding go, so the plan still adds up to the income. */
const ROUNDING_KEY = 'savings';

/** Amounts a person would write down: tens on a usual income, whole units on a small one, cents on a tiny one. */
const stepFor = (income: number): number => {
  if (income >= 1000) return 10;
  return income >= 100 ? 1 : 0.01;
};

/**
 * The quick-start amounts for an income: the same proportions as the example split, adding up to exactly the income.
 * Without an income the example amounts are used as they are.
 */
export const starterAmounts = (income: number): Record<string, number> => {
  const example = Object.fromEntries(STARTER_ENTRIES.map((entry) => [entry.key, entry.plannedAmount]));
  if (!Number.isFinite(income) || income <= 0) return example;

  const exampleTotal = STARTER_ENTRIES.reduce((sum, entry) => sum + entry.plannedAmount, 0);
  const step = stepFor(income);
  const scaled = Object.fromEntries(
    STARTER_ENTRIES.map((entry) => [entry.key, inCents(Math.floor((income * entry.plannedAmount) / exampleTotal / step) * step)]),
  );
  const given = Object.values(scaled).reduce((sum, amount) => sum + amount, 0);
  return { ...scaled, [ROUNDING_KEY]: inCents(scaled[ROUNDING_KEY] + income - given) };
};
