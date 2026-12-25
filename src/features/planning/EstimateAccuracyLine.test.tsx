import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import EstimateAccuracyLine from './EstimateAccuracyLine';
import { MIN_SCORED_TASKS, recordSuggestion } from './suggestionLog';

let tasks: unknown[] = [];
vi.mock('../../core/hooks/useDB', () => ({ default: () => ({ ready: true, getTasks: async () => tasks }) }));
vi.mock('../../core/context/ThemeContext', async () => {
  const { themes } = await import('../../core/themes');
  return { useTheme: () => ({ theme: themes.light ?? Object.values(themes)[0] }) };
});
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, o?: Record<string, unknown>) => `${key}${o ? JSON.stringify(o) : ''}` }) }));

const finished = (id: number, minutes: number) => ({ id, status: 'completed', timeLog: [{ type: 'focus', actualSeconds: minutes * 60 }] });
const seed = (n: number, actual: (i: number) => number) => {
  tasks = [];
  for (let i = 1; i <= n; i += 1) {
    recordSuggestion(i, { typedMin: 30, suggestedMin: 40, ratio: 1.25, basis: 'default-buffer', accepted: true });
    tasks.push(finished(i, actual(i)));
  }
};

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('EstimateAccuracyLine', () => {
  it('shows nothing before there are enough finished tasks', async () => {
    seed(MIN_SCORED_TASKS - 1, () => 35);
    const { container } = render(<EstimateAccuracyLine />);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).toBe('');
  });

  it('counts tasks finished within the suggested and the typed time', async () => {
    // 10 tasks: 6 take 35 min (within 40, over 30), 4 take 25 min (within both).
    seed(10, (i) => (i <= 6 ? 35 : 25));
    render(<EstimateAccuracyLine />);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('"total":10,"suggested":10,"typed":4'));
  });
});
