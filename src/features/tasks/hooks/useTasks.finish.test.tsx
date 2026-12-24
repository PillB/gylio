import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import useTasks from './useTasks';

const db = vi.hoisted(() => {
  const stored = { id: 1, title: 'Pay rent', status: 'pending', subtasks: [], updatedAt: '2026-01-01T09:00:00.000Z' };
  return {
    ready: true,
    getTasks: async () => [{ ...stored }],
    updateTask: async (_id: number, patch: object) => ({ ...stored, ...patch, updatedAt: '2026-06-01T09:00:00.000Z' }),
    insertTask: vi.fn(),
    deleteTask: vi.fn(),
  };
});
vi.mock('../../../core/hooks/useDB', () => ({ default: () => db }));
vi.mock('../../../core/hooks/useRewards', () => ({ default: () => ({ applyRewardsProgress: vi.fn(), rewardsOn: async () => false }) }));
// Reading the change aloud takes as long as the sentence does: the list is redrawn long before it ends.
vi.mock('../../../core/hooks/useAccessibility', () => ({ default: () => ({ speak: () => new Promise(() => undefined) }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

describe('a task just ticked', () => {
  it('carries the time it was ticked at once, so the list does not take it for one finished long ago', async () => {
    const { result } = renderHook(() => useTasks());
    await waitFor(() => expect(result.current.tasks).toHaveLength(1));

    act(() => void result.current.toggleTaskStatus(1));

    await waitFor(() => expect(result.current.tasks[0].status).toBe('completed'));
    expect(result.current.tasks[0].updatedAt).toBe('2026-06-01T09:00:00.000Z');
  });
});
