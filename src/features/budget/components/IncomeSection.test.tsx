import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import IncomeSection from './IncomeSection';

// Shows the English fallback text of each t() call, with {{planned}} filled in.
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, arg?: string | { defaultValue?: string; planned?: string }) => {
      if (typeof arg === 'string') return arg;
      return (arg?.defaultValue ?? key).replace('{{planned}}', arg?.planned ?? '');
    },
  }),
}));

afterEach(cleanup);

const show = (income: { source: string; amount: number }[], remaining: number) =>
  render(
    <IncomeSection income={income} remaining={remaining} onAdd={vi.fn()} onRemove={vi.fn()} onEdit={vi.fn()} />
  );

describe('IncomeSection remaining', () => {
  it('shows what is planned, not a negative balance, before any income is added', () => {
    show([], -1850);
    expect(screen.queryByText('-1850.00')).toBeNull();
    expect(screen.getByText('Add income to see what is left. Planned so far: 1850.00.')).toBeTruthy();
  });

  it('still shows a negative balance once income exists, because then it is over-planned', () => {
    show([{ source: 'Job', amount: 1000 }], -850);
    expect(screen.getByText('-850.00')).toBeTruthy();
  });

  it('shows zero as the goal when income is fully planned', () => {
    show([{ source: 'Job', amount: 1000 }], 0);
    expect(screen.getByText('0.00')).toBeTruthy();
  });
});
