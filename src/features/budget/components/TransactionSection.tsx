import React, { useCallback, useMemo } from 'react';
import { useClock } from '../../../core/hooks/useClock';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../core/context/ThemeContext';
import { useScreenState } from '../../../core/analytics/useScreenState';
import type { Budget, Transaction } from '../../../core/hooks/useDB';
import { useValidatedForm } from '../hooks/useValidatedForm';
import type { NewTransaction } from '../hooks/useBudgetData';
import { optionalText, parseMoney, validateTransaction, type TransactionFields } from '../utils/budgetValidation';
import { BudgetField, BudgetInput, PrimaryButton, RemovableRowList, SectionHeading, fieldStyle, stackStyle } from './BudgetControls';
import { FIELD_LIMITS } from '../../../core/utils/fieldLimits';

const EMPTY_TRANSACTION: TransactionFields = { amount: '', categoryName: '', date: '', note: '' };

type Props = {
  activeBudget: Budget | null;
  monthTransactions: Transaction[];
  onAdd: (budget: Budget, entry: NewTransaction, isNeed: boolean) => Promise<boolean>;
  onRemove: (id: number) => void;
};

type FormProps = { activeBudget: Budget; onAdd: Props['onAdd'] };

/** The new-expense form. Keyed by budget, so it starts afresh, with today's date when today is in that month. */
const TransactionForm: React.FC<FormProps> = ({ activeBudget, onAdd }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const validate = useCallback((values: TransactionFields) => validateTransaction(values, t), [t]);
  // Follows the clock, so a form left open past midnight starts its next expense on the new day.
  const today = useClock().dateKey;
  const initial = useMemo(
    () => ({ ...EMPTY_TRANSACTION, date: today.startsWith(activeBudget.month) ? today : '' }),
    [activeBudget.month, today]
  );
  const form = useValidatedForm(initial, validate);
  const categories = activeBudget.categories;
  const outside = form.values.date !== '' && !form.values.date.startsWith(activeBudget.month);

  const handleAdd = () => {
    if (!form.submit()) return;
    const { amount, categoryName, date, note } = form.values;
    const category = categories.find((entry) => entry.name === categoryName);
    if (!category) return;
    const entry = { amount: parseMoney(amount), categoryName, date, note: optionalText(note) };
    onAdd(activeBudget, entry, category.type === 'NEED').then((saved) => {
      if (saved) form.reset();
    });
  };

  return (
    <div style={stackStyle(theme)}>
      <BudgetInput
        type="number"
        label={t('amountLabel', 'Amount')}
        value={form.values.amount}
        onChange={(value) => form.setField('amount', value)}
        error={form.errorFor('amount')}
      />
      <BudgetField
        label={t('categoryLabel', 'Category')}
        tooltip={t(
          'tooltips.budget.transactionCategory',
          'Assign this expense to a budget category so it counts against that category\'s planned limit. If the right category does not exist yet, add it in the Categories section above first.'
        )}
        error={form.errorFor('categoryName')}
      >
        <select
          value={form.values.categoryName}
          onChange={(event) => form.setField('categoryName', event.target.value)}
          style={fieldStyle(theme)}
        >
          <option value="">{t('budget.selectCategory', 'Select category')}</option>
          {categories.map((category) => (
            <option key={category.name} value={category.name}>
              {category.name}
            </option>
          ))}
        </select>
      </BudgetField>
      <BudgetInput
        type="date"
        label={t('budget.transactionDateLabel', 'Date')}
        value={form.values.date}
        onChange={(value) => form.setField('date', value)}
        error={form.errorFor('date')}
      />
      {outside && (
        <p role="status" style={{ margin: 0, color: theme.colors.warningStrong, fontSize: '0.85rem' }}>
          {t('budget.dateOutsideMonth', { month: activeBudget.month })}
        </p>
      )}
      <BudgetInput
        label={t('notesLabel', 'Notes')}
        maxLength={FIELD_LIMITS.note}
        value={form.values.note}
        onChange={(value) => form.setField('note', value)}
      />
      <PrimaryButton fitContent onClick={handleAdd}>
        {t('budget.addTransaction', 'Add transaction')}
      </PrimaryButton>
    </div>
  );
};

const TransactionSection: React.FC<Props> = ({ activeBudget, monthTransactions, onAdd, onRemove }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const categories = activeBudget?.categories ?? [];
  // Counted so the funnel can tell people who were asked for a category from people offered the form.
  useScreenState('budget_transactions', categories.length === 0 ? 'needs_category' : 'form');

  return (
    <section data-tour="budget-transactions" style={stackStyle(theme)}>
      <SectionHeading
        tooltip={t(
          'tooltips.budget.transactions',
          'Log every expense or payment here. Each entry updates the category\'s actual total and keeps the spending chart in real time.'
        )}
      >
        {t('budget.transactionsHeading', 'Transactions')}
      </SectionHeading>
      {!activeBudget || categories.length === 0 ? (
        // Every transaction needs a category, so the form cannot be completed before one exists.
        <p style={{ margin: 0, color: theme.colors.muted }}>{t('budget.transactionsNeedCategory')}</p>
      ) : (
        <TransactionForm key={activeBudget.id} activeBudget={activeBudget} onAdd={onAdd} />
      )}
      {/* With no category, the line above already says why there is nothing here. */}
      {(categories.length > 0 || monthTransactions.length > 0) && (
        <RemovableRowList
          items={monthTransactions}
          emptyText={t('budget.emptyTransactions', 'No transactions yet.')}
          getKey={(entry) => entry.id}
          getName={(entry) => `${entry.note?.trim() || entry.categoryName} ${entry.amount.toFixed(2)}`}
          renderLabel={(entry) => (
            <>
              <div style={{ display: 'flex', gap: `${theme.spacing.sm}px`, flexWrap: 'wrap', alignItems: 'baseline' }}>
                <span style={{ fontWeight: 600, fontSize: '0.875rem', color: theme.colors.text, whiteSpace: 'nowrap' }}>
                  {entry.amount.toFixed(2)}
                </span>
                <span style={{ fontSize: '0.8125rem', color: theme.colors.muted, wordBreak: 'break-word', overflowWrap: 'anywhere' }}>
                  {entry.categoryName}
                </span>
              </div>
              <div style={{ fontSize: '0.75rem', color: theme.colors.muted, marginTop: 2 }}>{entry.date}</div>
            </>
          )}
          onRemove={(entry) => onRemove(entry.id)}
        />
      )}
    </section>
  );
};

export default TransactionSection;
