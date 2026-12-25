import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../core/context/ThemeContext';
import type { Budget } from '../../../core/hooks/useDB';
import { validateMonth } from '../utils/budgetValidation';
import { copySource } from '../utils/copySource';
import { BudgetInput, PrimaryButton, SecondaryButton, SectionHeading, ToggleButton, stackStyle } from './BudgetControls';

type Props = {
  budgets: Budget[];
  activeBudget: Budget | null;
  monthInput: string;
  monthTouched: boolean;
  /** Goes up each time something could not be saved because the month is not one. */
  monthRefused: number;
  onMonthChange: (value: string) => void;
  onSelect: (budget: Budget) => void;
  /** Called when the month is valid; opens or creates that month's budget. */
  onOpen: () => void;
  onRevealErrors: () => void;
  onDelete: () => Promise<boolean>;
  onCopy: (source: Budget) => Promise<boolean>;
  onCombine: () => Promise<boolean>;
};

type ConfirmProps = { month: string; onConfirm: () => void; onCancel: () => void };

const DeleteConfirm: React.FC<ConfirmProps> = ({ month, onConfirm, onCancel }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const prompt = t('budget.confirmDelete', { category: month });
  return (
    <div
      role="group"
      aria-label={prompt}
      style={{
        display: 'grid',
        gap: `${theme.spacing.xs}px`,
        padding: `${theme.spacing.xs}px`,
        borderRadius: theme.shape.radiusSm,
        border: `1px solid ${theme.colors.border}`,
        backgroundColor: theme.colors.surface,
      }}
    >
      <span>{prompt}</span>
      <div style={{ display: 'flex', gap: `${theme.spacing.xs}px`, flexWrap: 'wrap' }}>
        <PrimaryButton compact onClick={onConfirm}>
          {t('confirmLabel', 'Confirm')}
        </PrimaryButton>
        <SecondaryButton compact onClick={onCancel}>
          {t('cancelLabel', 'Cancel')}
        </SecondaryButton>
      </div>
    </div>
  );
};

/** One button per month, however many budgets the month has. */
const onePerMonth = (budgets: Budget[]): Budget[] => [...new Map(budgets.map((budget) => [budget.month, budget])).values()];

const DuplicateMonth: React.FC<{ count: number; month: string; onCombine: Props['onCombine'] }> = ({ count, month, onCombine }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const wrapper = useRef<HTMLDivElement>(null);
  if (count < 2) return null;
  const combine = () => {
    const section = wrapper.current?.closest('section');
    // This notice goes away once combined; keyboard focus moves to the month instead of nowhere.
    void onCombine().then((done) => {
      if (done) window.setTimeout(() => section?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus());
    });
  };
  return (
    <div ref={wrapper} role="status" style={{ display: 'grid', gap: theme.spacing.xs, padding: theme.spacing.sm, borderRadius: theme.shape.radiusSm, border: `1px solid ${theme.colors.border}` }}>
      <span>{t('budget.duplicate.notice', { month, count })}</span>
      <div>
        <SecondaryButton onClick={combine}>{t('budget.duplicate.combine')}</SecondaryButton>
      </div>
    </div>
  );
};

/** A new month starts from the last one, instead of typing every income and category again. */
const CopyPreviousMonth: React.FC<{ source: Budget | null; onCopy: Props['onCopy'] }> = ({ source, onCopy }) => {
  const { t } = useTranslation();
  // A second tap before the first is saved would create the month twice.
  const copying = useRef(false);
  const wrapper = useRef<HTMLDivElement>(null);
  if (!source) return null;
  const copy = () => {
    if (copying.current) return;
    copying.current = true;
    const section = wrapper.current?.closest('section');
    onCopy(source)
      .then((saved) => {
        // This button goes away once the month has lines; keyboard focus moves to that month instead of nowhere.
        if (saved) window.setTimeout(() => section?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus());
      })
      .finally(() => {
        copying.current = false;
      });
  };
  return (
    <div ref={wrapper}>
      <SecondaryButton onClick={copy}>
        {t('budget.copyFrom', { month: source.month })}
      </SecondaryButton>
    </div>
  );
};

/** The month's message is at the top, often off screen from the form that was refused: take the person to it. */
const useFocusOnRefusal = (refusals: number) => {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (refusals > 0) section.current?.querySelector('input')?.focus();
  }, [refusals]);
  return section;
};

const BudgetMonthSection: React.FC<Props> = ({
  budgets,
  activeBudget,
  monthInput,
  monthTouched,
  monthRefused,
  onMonthChange,
  onSelect,
  onOpen,
  onRevealErrors,
  onDelete,
  onCopy,
  onCombine,
}) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [confirming, setConfirming] = useState(false);
  const monthError = monthTouched ? validateMonth(monthInput, t) : '';
  const activeId = activeBudget?.id ?? null;

  // A pending delete confirmation never carries over to another month.
  useEffect(() => setConfirming(false), [activeId]);
  const section = useFocusOnRefusal(monthRefused);

  const handleOpen = () => {
    onRevealErrors();
    if (!validateMonth(monthInput, t)) onOpen();
  };

  return (
    <section ref={section} data-tour="budget-month" style={stackStyle(theme)}>
      <SectionHeading
        tooltip={t(
          'tooltips.budget.month',
          'Each budget covers one calendar month (YYYY-MM format). Create a new one at the start of each period — or switch to past months to review history.'
        )}
      >
        {t('budget.monthHeading', 'Budget month')}
      </SectionHeading>
      <BudgetInput
        label={t('periodLabel', 'Period')}
        value={monthInput}
        onChange={onMonthChange}
        error={monthError}
      />
      {budgets.length > 0 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: `${theme.spacing.xs}px` }}>
          {onePerMonth(budgets).sort((a, b) => b.month.localeCompare(a.month)).map((budget) => (
            <ToggleButton key={budget.month} selected={budget.month === activeBudget?.month} onClick={() => onSelect(budget)}>
              {budget.month}
            </ToggleButton>
          ))}
        </div>
      ) : null}
      {activeBudget && (
        <DuplicateMonth count={budgets.filter((budget) => budget.month === activeBudget.month).length} month={activeBudget.month} onCombine={onCombine} />
      )}
      <CopyPreviousMonth source={copySource(budgets, monthInput)} onCopy={onCopy} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: `${theme.spacing.sm}px` }}>
        <PrimaryButton onClick={handleOpen}>{t('budget.openBudget', 'Open budget')}</PrimaryButton>
        {activeBudget && confirming ? (
          <DeleteConfirm month={activeBudget.month} onConfirm={onDelete} onCancel={() => setConfirming(false)} />
        ) : null}
        {activeBudget && !confirming ? (
          <SecondaryButton onClick={() => setConfirming(true)}>{t('deleteLabel', 'Delete')}</SecondaryButton>
        ) : null}
      </div>
    </section>
  );
};

export default BudgetMonthSection;
