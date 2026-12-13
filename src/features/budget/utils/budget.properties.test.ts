/**
 * Properties of the budget and debt rules over generated inputs (fast-check), so a rule holds for amounts and lists
 * nobody thought to write down: totals split by type add up to the whole, progress stays in range, and paying more
 * never makes a debt last longer.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { actualByType, CATEGORY_TYPES, categoryProgress, plannedByType, sumPlanned, type BudgetCategory, type BudgetTransaction } from './budgetTotals';
import { simulateDebtPayoff, type DebtItem } from './debtPayoff';

const cents = fc.integer({ min: 0, max: 10_000_000 }).map((n) => n / 100);
const category = fc.record({ name: fc.constantFrom('Rent', 'Food', 'Fun', 'Savings', 'Card', 'Bus'), type: fc.constantFrom(...CATEGORY_TYPES), plannedAmount: cents });
const transaction = fc.record({ budgetMonth: fc.constant('2026-03'), categoryName: fc.constantFrom('Rent', 'Food', 'Fun', 'Savings', 'Card', 'Bus', 'Unknown'), amount: cents });
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const debt = fc.record({
  id: fc.uuid(),
  balance: fc.integer({ min: 100, max: 2_000_000 }).map((n) => n / 100),
  annualRate: fc.integer({ min: 0, max: 3500 }).map((n) => n / 100),
  minPayment: fc.integer({ min: 1000, max: 50_000 }).map((n) => n / 100),
});

describe('budget totals over generated budgets', () => {
  it('split the planned total by type without losing or adding money', () => {
    fc.assert(fc.property(fc.array(category, { maxLength: 30 }), (categories: BudgetCategory[]) => {
      expect(sum(Object.values(plannedByType(categories)))).toBeCloseTo(sumPlanned(categories), 6);
    }));
  });

  it('count every spend whose category is in the budget once, and nothing else', () => {
    fc.assert(fc.property(fc.array(category, { maxLength: 12 }), fc.array(transaction, { maxLength: 40 }), (categories: BudgetCategory[], transactions: BudgetTransaction[]) => {
      const known = new Set(categories.map((c) => c.name));
      const expected = sum(transactions.filter((t) => known.has(t.categoryName)).map((t) => t.amount));
      expect(sum(Object.values(actualByType(categories, transactions)))).toBeCloseTo(expected, 6);
    }));
  });

  it('keep progress between 0 and 1, and call it over exactly when spending passes the plan', () => {
    fc.assert(fc.property(cents, cents, (planned, spent) => {
      const { ratio, status } = categoryProgress(planned, spent);
      expect(ratio).toBeGreaterThanOrEqual(0);
      expect(ratio).toBeLessThanOrEqual(1);
      expect(status === 'over').toBe(spent > planned);
    }));
    // Spending exactly the plan is on plan, not over; random amounts almost never land on equal, so it gets its own run.
    fc.assert(fc.property(cents, (planned) => {
      expect(categoryProgress(planned, planned).status).not.toBe('over');
    }));
  });
});

describe('debt payoff over generated debts', () => {
  const debts = fc.array(debt, { minLength: 1, maxLength: 5 });
  const extra = fc.integer({ min: 0, max: 100_000 }).map((n) => n / 100);

  it('never takes longer when more is paid each month', () => {
    fc.assert(fc.property(debts, extra, extra, (items: DebtItem[], a, b) => {
      const [low, high] = a <= b ? [a, b] : [b, a];
      const slower = simulateDebtPayoff(items, 'AVALANCHE', low)!;
      const faster = simulateDebtPayoff(items, 'AVALANCHE', high)!;
      // When a payment does not cover the interest the simulation stops without paying off, and its month count only
      // says when it gave up (the panel shows "not paid off" then), so months are compared for paid-off plans only.
      fc.pre(slower.paidOff);
      expect(faster.paidOff).toBe(true);
      expect(faster.months).toBeLessThanOrEqual(slower.months);
      expect(faster.totalInterest).toBeLessThanOrEqual(slower.totalInterest + 1e-6);
    }));
  });

  it('charges no interest on debts with no interest rate, and pays them off in the months the money allows', () => {
    fc.assert(fc.property(debts, extra, (items: DebtItem[], more) => {
      const free = items.map((item) => ({ ...item, annualRate: 0 }));
      const result = simulateDebtPayoff(free, 'SNOWBALL', more)!;
      const owed = sum(free.map((d) => d.balance));
      // The simulation stops at 600 months (50 years) and reports a longer plan as not paid off.
      fc.pre(owed / result.monthlyPayment <= 599);
      expect(result.totalInterest).toBe(0);
      expect(result.paidOff).toBe(true);
      // The simulator counts a remaining balance of one cent or less per debt as paid off.
      const maximumResidual = free.length * 0.01;
      expect(result.months * result.monthlyPayment + maximumResidual + 1e-6).toBeGreaterThanOrEqual(owed);
      expect(result.months).toBeLessThanOrEqual(Math.ceil(owed / result.monthlyPayment - 1e-9) + 1);
    }), {
      examples: [[[{
        id: 'one-cent-residual', balance: 200.01, annualRate: 0, minPayment: 10,
      }], 0]],
    });
  });

  it('never charges more interest paying the highest rate first than paying the smallest balance first', () => {
    fc.assert(fc.property(debts, extra, (items: DebtItem[], more) => {
      const avalanche = simulateDebtPayoff(items, 'AVALANCHE', more)!;
      const snowball = simulateDebtPayoff(items, 'SNOWBALL', more)!;
      fc.pre(avalanche.paidOff && snowball.paidOff);
      expect(avalanche.totalInterest).toBeLessThanOrEqual(snowball.totalInterest + 0.01);
    }), {
      // Subtracting these minimum payments in opposite orders must treat an exact cent the same way.
      examples: [[[{
        id: 'small', balance: 251.1, annualRate: 14.72, minPayment: 254.18,
      }, {
        id: 'large', balance: 7079.39, annualRate: 26.6, minPayment: 67.98,
      }], 0.01]],
    });
  });
});
