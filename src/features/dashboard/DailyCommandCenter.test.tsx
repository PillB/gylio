import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import DailyCommandCenter from './DailyCommandCenter';

const localKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const tasks = [{ id: 1, title: 'Pay rent', status: 'pending', plannedDate: '', subtasks: [] }];
const updateTask = vi.fn(async () => null);
const dbApi = {
  ready: true,
  getTasks: async () => tasks,
  updateTask,
  getEvents: async () => [],
  getBudgets: async () => [],
  getTransactions: async () => [],
};

vi.mock('../../core/hooks/useDB', () => ({ default: () => dbApi }));
vi.mock('../../core/analytics', () => ({ track: vi.fn(), Events: {} }));
vi.mock('../../core/hooks/useAccessibility', () => ({
  default: () => ({ reduceMotionEnabled: true, animationsEnabled: false }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, fallback?: string) => (typeof fallback === 'string' ? fallback : key), i18n: { language: 'en' } }),
}));

beforeAll(() => {
  // West of UTC, where reading "YYYY-MM-DD" as UTC midnight lands on the previous day.
  process.env.TZ = 'America/Lima';
  tasks[0].plannedDate = localKey(new Date());
});

afterEach(cleanup);

describe('DailyCommandCenter', () => {
  it("shows a task planned for today in the person's own time zone", async () => {
    render(<DailyCommandCenter onExitSimplified={() => undefined} />);
    expect(await screen.findByText('Pay rent')).toBeTruthy();
  });

  it('is a named region inside the page, not a second main landmark (the app layout already has one)', async () => {
    render(<DailyCommandCenter onExitSimplified={() => undefined} />);
    await screen.findByText('Pay rent');
    expect(screen.queryByRole('main')).toBeNull();
    expect(screen.getByRole('region', { name: 'Daily Command Center' })).toBeTruthy();
  });

  it('sits under the app name as a second-level heading, with its panels one level below', async () => {
    render(<DailyCommandCenter onExitSimplified={() => undefined} />);
    await screen.findByText('Pay rent');
    expect(screen.queryAllByRole('heading', { level: 1 })).toEqual([]);
    expect(screen.getByRole('heading', { level: 2, name: 'Daily Command Center' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: /Today's Focus/ })).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
  });

  it('marks a task completed with the status the rest of the app understands', async () => {
    render(<DailyCommandCenter onExitSimplified={() => undefined} />);
    fireEvent.click(await screen.findByRole('checkbox'));
    await waitFor(() => expect(updateTask).toHaveBeenCalledWith(1, { status: 'completed' }));
  });
});
