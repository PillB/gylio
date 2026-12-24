/**
 * A ticked step stayed ticked for good: the morning after, a daily routine said "due" while every step was
 * already crossed off.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Routine } from '../../../core/hooks/useDB';
import useRoutines from './useRoutines';

const open = async () => {
  const screen = renderHook(() => useRoutines());
  await waitFor(() => expect(screen.result.current.loading).toBe(false));
  return screen;
};

const addTicked = async (frequency: Routine['frequency']) => {
  const screen = await open();
  await act(async () => {
    await screen.result.current.addRoutine({ title: 'Evening', frequency, steps: [{ label: 'Tidy desk', done: false }, { label: 'Pack bag', done: false }] });
  });
  await act(async () => { await screen.result.current.toggleStep(screen.result.current.routines[0].id, 0); });
};

const ticksOn = async (day: number) => {
  vi.setSystemTime(new Date(2026, 10, day, 8, 0));
  return (await open()).result.current.routines[0].steps.map((step) => step.done);
};

describe('how long a ticked routine step lasts', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 2, 21, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('is open again the next day for a daily routine', async () => {
    await addTicked('DAILY');
    expect(await ticksOn(2)).toEqual([true, false]);
    expect(await ticksOn(3)).toEqual([false, false]);
  });

  it('lasts a week for a weekly routine', async () => {
    await addTicked('WEEKLY');
    expect(await ticksOn(8)).toEqual([true, false]);
    expect(await ticksOn(9)).toEqual([false, false]);
  });

  it('ticking a step on a new day does not bring yesterday\'s ticks back', async () => {
    await addTicked('DAILY');
    vi.setSystemTime(new Date(2026, 10, 3, 8, 0));
    const screen = await open();
    await act(async () => { await screen.result.current.toggleStep(screen.result.current.routines[0].id, 1); });
    expect((await open()).result.current.routines[0].steps.map((step) => step.done)).toEqual([false, true]);
  });
});
