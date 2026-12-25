import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import BudgetView from './BudgetView.jsx';

// Characterization tests for the Budget screen. They pin the user-visible
// behaviour so the view can be split into smaller pieces without regressions.

type Budget = {
  id: number;
  month: string;
  income: { source: string; amount: number }[];
  categories: { name: string; type: string; plannedAmount: number }[];
};

const db = {
  budgets: [] as Budget[],
  transactions: [] as Record<string, unknown>[],
  debts: [] as Record<string, unknown>[],
};

const updateBudget = vi.fn(async (id: number, patch: Partial<Budget>) => {
  const current = db.budgets.find((budget) => budget.id === id);
  if (!current) return null;
  const next = { ...current, ...patch };
  db.budgets = db.budgets.map((budget) => (budget.id === id ? next : budget));
  return next;
});
const insertBudget = vi.fn(async (month: string, income: Budget['income'], categories: Budget['categories']) => {
  const created = { id: 100 + db.budgets.length, month, income, categories };
  db.budgets = [created, ...db.budgets];
  return created;
});
const deleteBudget = vi.fn(async () => true);
const insertTransaction = vi.fn(
  async (budgetMonth: string, amount: number, categoryName: string, isNeed: boolean, date: string, note: string | null) => ({
    id: 500 + db.transactions.length,
    budgetMonth,
    amount,
    categoryName,
    isNeed,
    date,
    note,
  })
);
const deleteTransaction = vi.fn(async () => true);
const insertDebt = vi.fn(
  async (name: string, balance: number, annualRate: number, minPayment: number, categoryName: string | null) => ({
    id: 900,
    name,
    balance,
    annualRate,
    minPayment,
    categoryName,
  })
);
const deleteDebt = vi.fn(async () => true);
const applyRewardsProgress = vi.fn(async () => undefined);

// Stable references, like the real hook's useCallback results.
const dbApi = {
    ready: true,
    getBudgets: async () => db.budgets,
    getTransactions: async () => db.transactions,
    getDebts: async () => db.debts,
    insertBudget,
    updateBudget,
    deleteBudget,
    insertTransaction,
    deleteTransaction,
    insertDebt,
    deleteDebt,
};

vi.mock('../core/hooks/useDB', () => ({ default: () => dbApi }));
vi.mock('../core/hooks/useRewards', () => ({ default: () => ({ applyRewardsProgress }) }));
vi.mock('../core/hooks/useGamification', () => ({ default: () => ({ gamificationEnabled: true }), readGamificationEnabled: async () => true }));
vi.mock('../core/hooks/useAccessibility', () => ({ default: () => ({ speak: () => undefined }) }));
const toast = { success: vi.fn() };
vi.mock('../core/context/ToastContext', () => ({ useToast: () => toast }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown> | string) =>
      options && typeof options === 'object' && Object.keys(options).length
        ? `${key} ${JSON.stringify(options)}`
        : key,
    i18n: { language: 'en' },
  }),
}));

const seedBudget = (): Budget => ({
  id: 1,
  month: '2026-09',
  income: [{ source: 'Salary', amount: 3000 }],
  categories: [
    { name: 'Rent', type: 'NEED', plannedAmount: 1200 },
    { name: 'Fun', type: 'WANT', plannedAmount: 300 },
  ],
});

/** The control a label names, found the way a screen reader finds it (label text only, no help button). */
const inputAfterLabel = (labelText: string) => screen.getByLabelText(labelText, { exact: true }) as HTMLInputElement;

const sentAs = (name: string) =>
  (JSON.parse(localStorage.getItem('analytics:queue') ?? '[]') as { name: string; props: unknown }[])
    .filter((event) => event.name === name)
    .map((event) => event.props);

const transactionSection = () => screen.getByText('budget.transactionsHeading').closest('section') as HTMLElement;

const renderLoaded = async () => {
  render(<BudgetView />);
  await screen.findByText('budget.incomeHeading');
};

beforeEach(() => {
  // The screen opens on this month, so the seeded September budget needs September to be this month.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 15));
  db.budgets = [seedBudget()];
  db.transactions = [
    { id: 1, budgetMonth: '2026-09', amount: 1300, categoryName: 'Rent', isNeed: true, date: '2026-09-02', note: null },
    { id: 2, budgetMonth: '2026-08', amount: 999, categoryName: 'Rent', isNeed: true, date: '2026-08-02', note: null },
  ];
  db.debts = [];
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('BudgetView', () => {
  it('shows the zero-based remaining amount as income minus planned', async () => {
    await renderLoaded();
    // 3000 income - (1200 + 300) planned
    expect(screen.getByText('1500.00')).toBeTruthy();
  });

  it('starts a new month from the last one, without copying its spending', async () => {
    await renderLoaded();
    fireEvent.change(inputAfterLabel('periodLabel'), { target: { value: '2026-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'budget.copyFrom {"month":"2026-09"}' }));
    await waitFor(() => expect(updateBudget).toHaveBeenCalled());

    const { income, categories } = seedBudget();
    expect(insertBudget).toHaveBeenCalledWith('2026-10', [], []);
    expect(updateBudget.mock.calls[0][1]).toEqual({ income, categories });
    expect(insertTransaction).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('button', { name: /budget.copyFrom/ })).toBeNull());
    const month = screen.getByRole('button', { name: '2026-10' });
    expect(month.getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(month));
  });

  it('opens on this month, not on whichever budget was made last', async () => {
    // Listed newest-created first, as the database returns them.
    db.budgets = [{ ...seedBudget(), id: 2, month: '2026-06', income: [] }, seedBudget()];
    await renderLoaded();
    expect(inputAfterLabel('periodLabel').value).toBe('2026-09');
    expect(screen.getAllByRole('button', { name: /^2026-/ }).map((button) => button.textContent)).toEqual(['2026-09', '2026-06']);

    cleanup();
    vi.setSystemTime(new Date(2026, 9, 1));
    await renderLoaded();
    expect(inputAfterLabel('periodLabel').value).toBe('2026-10');
    expect(screen.getByRole('button', { name: 'budget.copyFrom {"month":"2026-09"}' })).toBeTruthy();
  });

  it('shows one button for a month two devices both started, and combines the two when asked', async () => {
    db.budgets = [seedBudget(), { id: 2, month: '2026-09', income: [{ source: 'Side work', amount: 500 }], categories: [] }];
    await renderLoaded();
    expect(screen.getAllByRole('button', { name: '2026-09' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'budget.duplicate.combine' }));
    await waitFor(() => expect(deleteBudget).toHaveBeenCalledWith(2));
    expect(updateBudget.mock.calls[0]).toEqual([1, { income: [{ source: 'Salary', amount: 3000 }, { source: 'Side work', amount: 500 }], categories: seedBudget().categories }]);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'budget.duplicate.combine' })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: '2026-09' })));
  });

  it('blocks invalid income and shows inline errors without saving', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByText('budget.addIncome'));
    expect(screen.getByText('validation.sourceRequired')).toBeTruthy();
    expect(screen.getByText('validation.invalidNumber')).toBeTruthy();
    expect(updateBudget).not.toHaveBeenCalled();
  });

  it('appends valid income, clears the form and updates remaining', async () => {
    await renderLoaded();
    fireEvent.change(inputAfterLabel('budget.incomeSourceLabel'), { target: { value: '  Freelance ' } });
    fireEvent.change(inputAfterLabel('budget.incomeAmountLabel'), { target: { value: '250.5' } });
    fireEvent.click(screen.getByText('budget.addIncome'));
    await waitFor(() => expect(updateBudget).toHaveBeenCalledTimes(1));
    expect(updateBudget).toHaveBeenCalledWith(1, {
      income: [
        { source: 'Salary', amount: 3000 },
        { source: 'Freelance', amount: 250.5 },
      ],
    });
    await screen.findByText('1750.50');
    expect(inputAfterLabel('budget.incomeSourceLabel').value).toBe('');
  });

  it('lists only transactions from the active budget month', async () => {
    await renderLoaded();
    const section = within(transactionSection());
    expect(section.getByText('2026-09-02')).toBeTruthy();
    expect(section.getByText('1300.00')).toBeTruthy();
    expect(section.queryByText('2026-08-02')).toBeNull();
    expect(section.queryByText('999.00')).toBeNull();
  });

  it('marks a category over budget from this month spending only', async () => {
    await renderLoaded();
    // Rent: 1300 spent this month against 1200 planned; August spending ignored.
    // The same figures also appear in Planned vs actual; the category row is the one drawn as over.
    const rows = screen.getAllByText('budget.spentOfPlanned {"spent":"1300.00","planned":"1200.00"}');
    expect(rows.filter((row) => row.style.fontWeight === '700')).toHaveLength(1);
  });

  it('rejects a transaction whose category is not chosen', async () => {
    await renderLoaded();
    fireEvent.change(inputAfterLabel('amountLabel'), { target: { value: '20' } });
    fireEvent.change(inputAfterLabel('budget.transactionDateLabel'), { target: { value: '2026-09-10' } });
    fireEvent.click(screen.getByText('budget.addTransaction'));
    expect(screen.getByText('validation.categoryRequired')).toBeTruthy();
    expect(insertTransaction).not.toHaveBeenCalled();
  });

  it('saves a transaction with the need flag taken from its category', async () => {
    await renderLoaded();
    fireEvent.change(inputAfterLabel('amountLabel'), { target: { value: '45' } });
    fireEvent.change(inputAfterLabel('budget.transactionDateLabel'), { target: { value: '2026-09-10' } });
    fireEvent.change(within(transactionSection()).getByRole('combobox'), { target: { value: 'Fun' } });
    fireEvent.click(screen.getByText('budget.addTransaction'));
    await waitFor(() => expect(insertTransaction).toHaveBeenCalledWith('2026-09', 45, 'Fun', false, '2026-09-10', null));
    const row = (await within(transactionSection()).findByText('2026-09-10')).closest('li') as HTMLElement;
    expect(within(row).getByText('45.00')).toBeTruthy();
    expect(within(row).getByText('Fun')).toBeTruthy();
  });

  it('only deletes the budget after an explicit confirmation', async () => {
    await renderLoaded();
    const monthSection = screen.getByText('budget.monthHeading').closest('section') as HTMLElement;
    fireEvent.click(within(monthSection).getByText('deleteLabel'));
    expect(deleteBudget).not.toHaveBeenCalled();
    fireEvent.click(within(monthSection).getByText('cancelLabel'));
    expect(within(monthSection).queryByText('confirmLabel')).toBeNull();
    fireEvent.click(within(monthSection).getByText('deleteLabel'));
    fireEvent.click(within(monthSection).getByText('confirmLabel'));
    await waitFor(() => expect(deleteBudget).toHaveBeenCalledWith(1));
  });

  it('validates debts and projects payoff with the remaining amount as extra payment', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByText('budget.addDebt'));
    expect(screen.getByText('validation.titleRequired')).toBeTruthy();
    expect(insertDebt).not.toHaveBeenCalled();

    fireEvent.change(inputAfterLabel('titleLabel'), { target: { value: 'Card' } });
    fireEvent.change(inputAfterLabel('budget.balanceLabel'), { target: { value: '1000' } });
    fireEvent.change(inputAfterLabel('budget.annualRateLabel'), { target: { value: '0' } });
    fireEvent.change(inputAfterLabel('budget.minPaymentLabel'), { target: { value: '100' } });
    fireEvent.change(inputAfterLabel('budget.dueDayLabel'), { target: { value: '40' } });
    fireEvent.click(screen.getByText('budget.addDebt'));
    expect(screen.getByText('validation.dueDayRange')).toBeTruthy();
    expect(insertDebt).not.toHaveBeenCalled();
    fireEvent.change(inputAfterLabel('budget.dueDayLabel'), { target: { value: '15' } });
    fireEvent.click(screen.getByText('budget.addDebt'));
    await waitFor(() => expect(insertDebt).toHaveBeenCalledWith('Card', 1000, 0, 100, null, 15));
    // 100 minimum + 1500 remaining pays 1000 at 0% in one month.
    await screen.findByText('budget.payoffTimeline {"months":1}');
    expect(screen.getByText('budget.payoffExtraHint {"extra":"1500.00"}')).toBeTruthy();
  });

  it('awards the weekly review once and confirms it', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByText('budget.logReview'));
    await screen.findByText('budget.reviewLogged');
    expect(applyRewardsProgress).toHaveBeenCalledWith({ points: 15, budgetReviewed: true });
  });

  it('offers the quick-start categories only while a budget has none, and adds all eight', async () => {
    await renderLoaded();
    expect(screen.queryByText(/budget\.quickStart\.btn/)).toBeNull();
    cleanup();

    db.budgets = [{ ...seedBudget(), categories: [] }];
    await renderLoaded();
    fireEvent.click(screen.getByText(/budget\.quickStart\.btn/));
    await waitFor(() => expect(updateBudget).toHaveBeenCalledTimes(1));
    const [, patch] = updateBudget.mock.calls[0];
    expect(patch.categories?.map((entry) => entry.type)).toEqual(['NEED', 'NEED', 'NEED', 'NEED', 'WANT', 'WANT', 'GOAL', 'GOAL']);
    // The month's income is 3000: the plan uses all of it, where the fixed amounts always came to 1850.
    expect(patch.categories?.reduce((sum, entry) => sum + entry.plannedAmount, 0)).toBe(3000);
    expect(patch.categories?.[0].plannedAmount).toBe(1290);
    await waitFor(() => expect(screen.queryByText(/budget\.quickStart\.btn/)).toBeNull());
  });

  it('says when the open month has no transactions yet', async () => {
    db.transactions = [];
    await renderLoaded();
    expect(screen.getByRole('status').textContent).toContain('budget.noTransactionsYet');
  });

  describe('before the month has a plan', () => {
    const emptyMonth = (patch: Partial<Budget> = {}) => {
      db.budgets = [{ id: 1, month: '2026-09', income: [], categories: [], ...patch }];
      db.transactions = [];
    };

    it('asks for a category in place of a transaction form that could not be completed', async () => {
      emptyMonth();
      await renderLoaded();
      const section = within(transactionSection());
      expect(section.getByText('budget.transactionsNeedCategory')).toBeTruthy();
      expect(section.queryByLabelText('amountLabel', { exact: true })).toBeNull();
      expect(section.queryByRole('button', { name: 'budget.addTransaction' })).toBeNull();
      // One line, not two: "No transactions yet" would repeat it.
      expect(section.queryByText('budget.emptyTransactions')).toBeNull();
    });

    it('counts who was asked for a category and who was offered the form', async () => {
      localStorage.removeItem('analytics:queue');
      emptyMonth();
      const first = render(<BudgetView />);
      await screen.findByText('budget.incomeHeading');
      expect(sentAs('screen_state')).toEqual([{ screen: 'budget_transactions', state: 'needs_category' }]);
      first.unmount();

      localStorage.removeItem('analytics:queue');
      emptyMonth({ categories: [{ name: 'Rent', type: 'NEED', plannedAmount: 0 }] });
      await renderLoaded();
      expect(sentAs('screen_state')).toEqual([{ screen: 'budget_transactions', state: 'form' }]);
    });

    it('still lists what was spent in a category that has since been removed', async () => {
      emptyMonth();
      db.transactions = [{ id: 1, budgetMonth: '2026-09', amount: 12, categoryName: 'Fun', isNeed: false, date: '2026-09-02', note: null }];
      await renderLoaded();
      expect(within(transactionSection()).getByText('Fun')).toBeTruthy();
    });

    it('shows the transaction form as soon as there is one category', async () => {
      emptyMonth({ categories: [{ name: 'Rent', type: 'NEED', plannedAmount: 0 }] });
      await renderLoaded();
      const section = within(transactionSection());
      expect(section.queryByText('budget.transactionsNeedCategory')).toBeNull();
      expect(section.getByLabelText('amountLabel', { exact: true })).toBeTruthy();
      expect(section.getByRole('button', { name: 'budget.addTransaction' })).toBeTruthy();
      expect(section.getByText('budget.emptyTransactions')).toBeTruthy();
    });

    it('says what the comparison will show instead of drawing empty bars under a legend', async () => {
      emptyMonth({ categories: [{ name: 'Rent', type: 'NEED', plannedAmount: 0 }] });
      await renderLoaded();
      expect(screen.getByText('budget.planActualEmpty')).toBeTruthy();
      expect(screen.queryByText('budget.planActualHint')).toBeNull();
      expect(screen.queryByText('budget.needsLabel')).toBeNull();
    });

    it('draws the comparison once something is planned or spent', async () => {
      await renderLoaded();
      expect(screen.queryByText('budget.planActualEmpty')).toBeNull();
      expect(screen.getByText('budget.planActualHint')).toBeTruthy();
      expect(screen.getByText('budget.needsLabel')).toBeTruthy();
      expect(screen.getByText('budget.wantsLabel')).toBeTruthy();
    });

    it('draws it for spending with nothing planned', async () => {
      emptyMonth({ categories: [{ name: 'Fun', type: 'WANT', plannedAmount: 0 }] });
      db.transactions = [{ id: 1, budgetMonth: '2026-09', amount: 12, categoryName: 'Fun', isNeed: false, date: '2026-09-02', note: null }];
      await renderLoaded();
      expect(screen.getByText('budget.planActualHint')).toBeTruthy();
    });

    it('offers the weekly review only once there is income or a category to review', async () => {
      emptyMonth();
      const first = render(<BudgetView />);
      await screen.findByText('budget.incomeHeading');
      expect(screen.queryByRole('button', { name: 'budget.logReview' })).toBeNull();
      first.unmount();

      emptyMonth({ income: [{ source: 'Salary', amount: 10 }] });
      const second = render(<BudgetView />);
      await screen.findByText('budget.incomeHeading');
      expect(screen.getByRole('button', { name: 'budget.logReview' })).toBeTruthy();
      second.unmount();

      emptyMonth({ categories: [{ name: 'Rent', type: 'NEED', plannedAmount: 0 }] });
      render(<BudgetView />);
      await screen.findByText('budget.incomeHeading');
      expect(screen.getByRole('button', { name: 'budget.logReview' })).toBeTruthy();
    });

    it('has no weekly review before a month is open', async () => {
      db.budgets = [];
      db.transactions = [];
      await renderLoaded();
      expect(screen.queryByRole('button', { name: 'budget.logReview' })).toBeNull();
      expect(within(transactionSection()).getByText('budget.transactionsNeedCategory')).toBeTruthy();
    });
  });

  it('names a section heading without its help button', async () => {
    await renderLoaded();
    const heading = screen.getByRole('heading', { level: 3, name: 'budget.transactionsHeading' });
    expect(within(heading).queryByRole('button')).toBeNull();
    expect(within(heading.parentElement as HTMLElement).getAllByRole('button')).toHaveLength(1);
  });

  it('names every Budget field by its label alone', async () => {
    await renderLoaded();
    for (const label of ['budget.incomeSourceLabel', 'budget.incomeAmountLabel', 'amountLabel', 'budget.transactionDateLabel']) {
      expect(inputAfterLabel(label).tagName).toBe('INPUT');
    }
    expect(screen.getByLabelText('budget.categoryTypeLabel', { exact: true }).tagName).toBe('SELECT');
  });

  describe('undo after a delete', () => {
    beforeEach(() => localStorage.removeItem('analytics:queue'));
    const removalEvents = () =>
      (JSON.parse(localStorage.getItem('analytics:queue') ?? '[]') as { name: string; props: unknown }[])
        .filter((event) => event.name === 'budget_removal')
        .map((event) => event.props);
    const lastUndo = () => {
      const [message, action] = toast.success.mock.calls[toast.success.mock.calls.length - 1] as [string, { label: string; onClick: () => void }];
      return { message, action };
    };

    it('puts a deleted category back in the same place', async () => {
      await renderLoaded();
      fireEvent.click(screen.getByRole('button', { name: 'budget.deleteNamed {"name":"Rent"}' }));
      await waitFor(() => expect(toast.success).toHaveBeenCalled());
      expect(db.budgets[0].categories.map((c) => c.name)).toEqual(['Fun']);
      const { message, action } = lastUndo();
      expect(message).toBe('budget.removed {"name":"Rent"}');
      expect(action.label).toBe('budget.undoRemove');
      action.onClick();
      await waitFor(() => expect(db.budgets[0].categories.map((c) => c.name)).toEqual(['Rent', 'Fun']));
      // Counted for the funnel without the line's name or amount.
      await waitFor(() => expect(removalEvents()).toEqual([{ kind: 'category', step: 'removed' }, { kind: 'category', step: 'undone' }]));
      expect(localStorage.getItem('analytics:queue')).not.toContain('Rent');
    });

    it('restores into the budget as it is now, keeping lines added after the delete', async () => {
      await renderLoaded();
      fireEvent.click(screen.getByRole('button', { name: 'budget.deleteNamed {"name":"Salary"}' }));
      await waitFor(() => expect(toast.success).toHaveBeenCalled());
      const { action } = lastUndo();
      fireEvent.change(inputAfterLabel('budget.incomeSourceLabel'), { target: { value: 'Freelance' } });
      fireEvent.change(inputAfterLabel('budget.incomeAmountLabel'), { target: { value: '200' } });
      fireEvent.click(screen.getByText('budget.addIncome'));
      await waitFor(() => expect(db.budgets[0].income.map((i) => i.source)).toEqual(['Freelance']));
      action.onClick();
      await waitFor(() => expect(db.budgets[0].income.map((i) => i.source)).toEqual(['Salary', 'Freelance']));
    });

    it('saves a deleted expense again', async () => {
      await renderLoaded();
      fireEvent.click(within(transactionSection()).getByRole('button', { name: /budget\.deleteNamed/ }));
      await waitFor(() => expect(deleteTransaction).toHaveBeenCalledWith(1));
      lastUndo().action.onClick();
      await waitFor(() => expect(insertTransaction).toHaveBeenCalledWith('2026-09', 1300, 'Rent', true, '2026-09-02', null));
    });

    it('offers no undo when the delete did not happen', async () => {
      deleteTransaction.mockResolvedValueOnce(false);
      await renderLoaded();
      fireEvent.click(within(transactionSection()).getByRole('button', { name: /budget\.deleteNamed/ }));
      await waitFor(() => expect(deleteTransaction).toHaveBeenCalled());
      expect(toast.success).not.toHaveBeenCalled();
    });
  });

  describe('data freshness banner', () => {
    afterEach(() => vi.useRealTimers());

    it('does not raise a stale alert on a budget with no transactions yet', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 9, 28));
      db.budgets = [{ ...seedBudget(), month: '2026-10' }];
      db.transactions = [];
      await renderLoaded();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByText(/budget.noTransactionsYet/)).toBeTruthy();
    });

    it('still warns when transactions exist but the latest is over a week old', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 9, 28));
      db.budgets = [{ ...seedBudget(), month: '2026-10' }];
      db.transactions = [
        { id: 1, budgetMonth: '2026-10', amount: 40, categoryName: 'Rent', isNeed: true, date: '2026-10-02', note: null },
      ];
      await renderLoaded();
      expect(screen.getByRole('alert')).toBeTruthy();
    });
  });
});

describe('BudgetView month, amounts and dates', () => {
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

  it.each(['banana', '2026-13', '2026-1'])('does not start a budget for the month %s', async (month) => {
    const consoleError = vi.spyOn(console, 'error');
    await renderLoaded();
    fireEvent.change(inputAfterLabel('periodLabel'), { target: { value: month } });
    press('budget.openBudget');
    fireEvent.change(inputAfterLabel('budget.incomeSourceLabel'), { target: { value: 'Job' } });
    fireEvent.change(inputAfterLabel('budget.incomeAmountLabel'), { target: { value: '10' } });
    press('budget.addIncome');
    await waitFor(() => expect(screen.getByText('validation.periodFormat')).toBeTruthy());
    // The refused save takes the person to the month field, and is not logged as a fault.
    await waitFor(() => expect(document.activeElement).toBe(inputAfterLabel('periodLabel')));
    expect(consoleError).not.toHaveBeenCalled();
    expect(insertBudget).not.toHaveBeenCalled();
    expect(updateBudget).not.toHaveBeenCalled();
  });

  it('changes a planned amount in place and puts focus back on Edit', async () => {
    await renderLoaded();
    press('editNamed {"name":"Fun"}');
    const field = screen.getByLabelText('budget.newAmountFor {"name":"Fun"}');
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: '450' } });
    press('saveLabel');
    await waitFor(() => expect(updateBudget).toHaveBeenCalledWith(1, {
      categories: [
        { name: 'Rent', type: 'NEED', plannedAmount: 1200 },
        { name: 'Fun', type: 'WANT', plannedAmount: 450 },
      ],
    }));
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('editNamed {"name":"Fun"}'));
    expect(sentAs('budget_action')).toEqual([{ action: 'edit_amount', section: 'category' }]);
  });

  it('changes an income amount, and refuses one that is not an amount', async () => {
    await renderLoaded();
    press('editNamed {"name":"Salary"}');
    const field = screen.getByLabelText('budget.newAmountFor {"name":"Salary"}');
    fireEvent.change(field, { target: { value: '0' } });
    press('saveLabel');
    expect(screen.getByText('validation.amountPositive')).toBeTruthy();
    expect(updateBudget).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: '3100' } });
    press('saveLabel');
    await waitFor(() => expect(updateBudget).toHaveBeenCalledWith(1, { income: [{ source: 'Salary', amount: 3100 }] }));
  });

  it('starts an expense on today, and says when the date is in another month', async () => {
    await renderLoaded();
    const date = within(transactionSection()).getByLabelText('budget.transactionDateLabel') as HTMLInputElement;
    expect(date.value).toBe('2026-09-15');
    expect(screen.queryByText(/budget\.dateOutsideMonth/)).toBeNull();
    fireEvent.change(date, { target: { value: '2026-07-01' } });
    expect(screen.getByText('budget.dateOutsideMonth {"month":"2026-09"}')).toBeTruthy();
  });

  it('gives no payoff comparison when the payments never clear the debt', async () => {
    db.debts = [{ id: 1, name: 'Card', balance: 100000, annualRate: 90, minPayment: 1, categoryName: null }];
    db.budgets = [{ ...seedBudget(), income: [{ source: 'Salary', amount: 1500 }] }];
    await renderLoaded();
    expect(screen.getByText('budget.payoffInfeasible')).toBeTruthy();
    expect(screen.queryByText(/budget\.payoffCompare/)).toBeNull();
  });

  it('moves the untouched expense date to the new day after midnight, but keeps one that was picked', async () => {
    await renderLoaded();
    const date = () => within(transactionSection()).getByLabelText('budget.transactionDateLabel') as HTMLInputElement;
    const comeBackOn = (day: number) => {
      vi.setSystemTime(new Date(2026, 8, day, 8, 0));
      fireEvent(document, new Event('visibilitychange'));
    };
    comeBackOn(16);
    await waitFor(() => expect(date().value).toBe('2026-09-16'));
    fireEvent.change(date(), { target: { value: '2026-09-02' } });
    comeBackOn(17);
    expect(date().value).toBe('2026-09-02');
  });
});

