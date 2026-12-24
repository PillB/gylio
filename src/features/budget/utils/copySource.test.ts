import { describe, expect, it } from 'vitest';
import type { Budget } from '../../../core/hooks/useDB';
import { copySource } from './copySource';

const budget = (month: string, lines = 1): Budget => ({
  id: Number(month.replace('-', '')),
  month,
  income: Array.from({ length: lines }, () => ({ source: 'Pay', amount: 100 })),
  categories: [],
  createdAt: null,
});

describe('copySource', () => {
  it('is the latest earlier month with something in it', () => {
    const budgets = [budget('2026-08'), budget('2026-10'), budget('2026-11', 0), budget('2027-02')];
    expect(copySource(budgets, '2026-12')?.month).toBe('2026-10');
    expect(copySource(budgets, '2026-11')?.month).toBe('2026-10');
  });

  it('offers nothing once the month has its own lines, has no earlier month, or is not a month', () => {
    expect(copySource([budget('2026-10'), budget('2026-12')], '2026-12')).toBeNull();
    expect(copySource([budget('2026-10')], '2026-09')).toBeNull();
    expect(copySource([budget('2026-10')], '2026')).toBeNull();
  });
});
