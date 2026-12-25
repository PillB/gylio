import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SCHEMAS } from '../../../worker/src/schemas';
import { validateFeedback } from '../../../worker/src/feedback';
import { FEEDBACK_LIMITS, FIELD_LIMITS } from './fieldLimits';
import DebtSection from '../../features/budget/components/DebtSection';
import CategorySection from '../../features/budget/components/CategorySection';
import TransactionSection from '../../features/budget/components/TransactionSection';
import EventFormFields from '../../features/calendar/components/EventFormFields';
import { useEventForm } from '../../features/calendar/hooks/useEventForm';
import TaskEditForm from '../../features/tasks/components/TaskEditForm';
import FeedbackForm from '../../features/feedback/FeedbackForm';
import QuickSetup from '../../onboarding/steps/QuickSetup.jsx';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

afterEach(cleanup);

// A value longer than the Worker accepts is saved on the device and then refused for good, so it never
// reaches the account. Every place a person types synced text has to stop at the Worker's number.

const limitOf = (label: string | RegExp) => (screen.getByLabelText(label, { selector: 'input, textarea' }) as HTMLInputElement).maxLength;

describe('form limits match the Worker', () => {
  /** Every synced text field the Worker bounds, with the number the app uses for it. */
  const bounded: [string, string, number][] = [
    ['tasks', 'title', FIELD_LIMITS.title],
    ['tasks', 'implementationIntention', FIELD_LIMITS.intention],
    ['events', 'title', FIELD_LIMITS.title],
    ['events', 'description', FIELD_LIMITS.eventDescription],
    ['events', 'location', FIELD_LIMITS.location],
    ['transactions', 'categoryName', FIELD_LIMITS.name],
    ['transactions', 'note', FIELD_LIMITS.note],
    ['debts', 'name', FIELD_LIMITS.name],
    ['debts', 'categoryName', FIELD_LIMITS.name],
  ];
  /** Bounded on the server but never typed: ids and month keys the app makes itself. */
  const generated = ['budgets.month', 'transactions.budgetMonth', 'tasks.calendarEventId', 'events.taskId'];

  it('covers every bounded string in the record schema', () => {
    const inSchema = Object.entries(SCHEMAS).flatMap(([entity, schema]) =>
      Object.entries(schema).filter(([, rule]) => rule.maxLength !== undefined).map(([field]) => `${entity}.${field}`),
    );
    expect(inSchema.sort()).toEqual([...bounded.map(([entity, field]) => `${entity}.${field}`), ...generated].sort());
  });

  it.each(bounded)('%s.%s', (entity, field, limit) => {
    expect(limit).toBe(SCHEMAS[entity][field].maxLength);
  });

  it.each(Object.entries(FEEDBACK_LIMITS))('a feedback %s is cut at %i characters by the Worker', (field, limit) => {
    const long = 'x'.repeat(limit + 1);
    const result = validateFeedback({ kind: 'bug', title: 'A title', description: 'A long enough description', [field]: long });
    const stored = 'value' in result ? (result.value as unknown as Record<string, string>)[field] : '';
    expect(stored).toHaveLength(limit);
  });
});

describe('inputs stop at the limit', () => {
  it('debt name and linked category', () => {
    render(<DebtSection debts={[]} extraPayment={0} onAdd={vi.fn()} onRemove={vi.fn()} onAddBillTask={vi.fn()} />);
    expect(limitOf(/^titleLabel/)).toBe(FIELD_LIMITS.name);
    expect(limitOf(/^budget\.debtCategoryLabel/)).toBe(FIELD_LIMITS.name);
  });

  it('budget category name', () => {
    render(<CategorySection categories={[]} spentByCategory={new Map()} onAdd={vi.fn()} onAddMany={vi.fn()} onRemove={vi.fn()} onEdit={vi.fn()} />);
    expect(limitOf(/^categoryLabel/)).toBe(FIELD_LIMITS.name);
  });

  it('expense note', () => {
    const budget = { id: 1, month: '2026-12', income: [], categories: [{ name: 'Rent', type: 'NEED' as const, plannedAmount: 1 }] };
    render(<TransactionSection activeBudget={budget as never} monthTransactions={[]} onAdd={vi.fn()} onRemove={vi.fn()} />);
    expect(limitOf(/^notesLabel/)).toBe(FIELD_LIMITS.note);
  });

  it('event title, place and notes', () => {
    const { result } = renderHook(() => useEventForm((key: string) => key));
    render(<EventFormFields form={result.current} tasks={[]} />);
    expect(limitOf(/^titleLabel/)).toBe(FIELD_LIMITS.title);
    expect(limitOf(/^calendarLocationLabel/)).toBe(FIELD_LIMITS.location);
    expect(limitOf(/^calendarDescriptionLabel/)).toBe(FIELD_LIMITS.eventDescription);
  });

  it('the first task typed during onboarding', () => {
    const { container } = render(<QuickSetup data={{ starterGoal: '' }} onUpdate={vi.fn()} t={(key: string) => key} />);
    expect(container.querySelector('textarea')?.maxLength).toBe(FIELD_LIMITS.title);
  });

  it('the title of a task being edited', () => {
    const task = { id: 1, title: 'Old', subtasks: [], plannedDate: null, energyRequired: 'medium', estimateMin: null };
    const actions = { saveEdit: vi.fn(), cancelEdit: vi.fn(), estimateSamples: [] };
    const { container } = render(<TaskEditForm task={task as never} actions={actions as never} />);
    expect(container.querySelector<HTMLInputElement>('#edit-title-1')?.maxLength).toBe(FIELD_LIMITS.title);
  });

  it('every text field of a bug report', () => {
    render(
      <MemoryRouter>
        <FeedbackForm onSubmitted={vi.fn()} />
      </MemoryRouter>,
    );
    expect(limitOf(/^feedback\.title/)).toBe(FEEDBACK_LIMITS.title);
    expect(limitOf(/^feedback\.descriptionLabel\.bug/)).toBe(FEEDBACK_LIMITS.description);
    expect(limitOf(/^feedback\.steps/)).toBe(FEEDBACK_LIMITS.stepsToReproduce);
    expect(limitOf(/^feedback\.expected/)).toBe(FEEDBACK_LIMITS.expected);
    expect(limitOf(/^feedback\.actual/)).toBe(FEEDBACK_LIMITS.actual);
  });
});
