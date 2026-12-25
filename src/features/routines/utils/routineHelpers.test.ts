import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createEmptyRoutineSteps,
  normalizeRoutineSteps,
  validateRoutineForm,
  isRoutineDueToday,
  formatTriggerTime,
  formatLocalDateKey,
  recentLocalDateKeys,
  currentSteps,
} from './routineHelpers';

const t = (key: string) => key;

describe('createEmptyRoutineSteps', () => {
  it('creates the requested number of steps', () => {
    const steps = createEmptyRoutineSteps(3);
    expect(steps).toHaveLength(3);
    expect(steps[0]).toEqual({ label: '', done: false });
  });

  it('defaults to 3 steps', () => {
    expect(createEmptyRoutineSteps()).toHaveLength(3);
  });
});

describe('normalizeRoutineSteps', () => {
  it('filters blank labels', () => {
    const steps = [
      { label: 'Wake up', done: false },
      { label: '  ', done: false },
      { label: 'Drink water', done: true },
    ];
    const result = normalizeRoutineSteps(steps);
    expect(result).toHaveLength(2);
    expect(result[0].label).toBe('Wake up');
  });

  it('trims labels', () => {
    const steps = [{ label: '  Brush teeth  ', done: false }];
    expect(normalizeRoutineSteps(steps)[0].label).toBe('Brush teeth');
  });
});

describe('validateRoutineForm', () => {
  it('requires a title', () => {
    const result = validateRoutineForm({ title: '', steps: [] }, t);
    expect(result.title).toBeTruthy();
  });

  it('passes valid form', () => {
    const result = validateRoutineForm({ title: 'Morning routine', steps: [] }, t);
    expect(result.title).toBe('');
  });
});

describe('local calendar keys', () => {
  it('uses local calendar fields instead of UTC serialization', () => {
    const localLateEvening = new Date(2026, 7, 23, 23, 30, 0, 0);
    expect(formatLocalDateKey(localLateEvening)).toBe('2026-08-23');
  });

  it('builds a stable ordered local-day window', () => {
    const now = new Date(2026, 0, 2, 23, 30, 0, 0);
    expect(recentLocalDateKeys(3, now)).toEqual(['2025-12-31', '2026-01-01', '2026-01-02']);
  });

  it('returns an empty window for non-positive counts', () => {
    expect(recentLocalDateKeys(0, new Date())).toEqual([]);
    expect(recentLocalDateKeys(-5, new Date())).toEqual([]);
  });
});

describe('isRoutineDueToday', () => {
  it('DAILY routine with no lastCompletedAt is due', () => {
    expect(isRoutineDueToday({ frequency: 'DAILY', lastCompletedAt: null })).toBe(true);
  });

  it('DAILY routine completed today is not due', () => {
    const today = new Date().toISOString();
    expect(isRoutineDueToday({ frequency: 'DAILY', lastCompletedAt: today })).toBe(false);
  });

  it('DAILY routine completed yesterday is due', () => {
    const yesterday = new Date(Date.now() - 86400 * 1000).toISOString();
    expect(isRoutineDueToday({ frequency: 'DAILY', lastCompletedAt: yesterday })).toBe(true);
  });

  it('WEEKLY routine with no lastCompletedAt is due', () => {
    expect(isRoutineDueToday({ frequency: 'WEEKLY', lastCompletedAt: null })).toBe(true);
  });
});

describe('formatTriggerTime', () => {
  it('returns empty string for null', () => {
    expect(formatTriggerTime(null)).toBe('');
  });

  it('returns the time string as-is for valid HH:mm', () => {
    expect(formatTriggerTime('07:30')).toBe('07:30');
  });
});

describe('currentSteps for ticks saved before days were recorded', () => {
  const steps = [{ label: 'Tidy desk', done: true }];
  const now = new Date(2026, 10, 3, 8, 0);

  it('clears them once the last completion is from an earlier day', () => {
    expect(currentSteps({ frequency: 'DAILY', lastCompletedAt: new Date(2026, 10, 2, 21).toISOString(), steps }, now)[0].done).toBe(false);
  });

  it('keeps them when the routine was never completed', () => {
    expect(currentSteps({ frequency: 'DAILY', lastCompletedAt: null, steps }, now)[0].done).toBe(true);
  });
});

describe('isRoutineDueToday by calendar day', () => {
  afterEach(() => vi.useRealTimers());
  const at = (now: Date) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
  };

  it('a weekly routine done on a Friday evening is due again the next Friday morning', () => {
    const done = new Date(2026, 11, 18, 21, 0).toISOString();
    at(new Date(2026, 11, 24, 23, 0));
    expect(isRoutineDueToday({ frequency: 'WEEKLY', lastCompletedAt: done })).toBe(false);
    at(new Date(2026, 11, 25, 7, 0));
    expect(isRoutineDueToday({ frequency: 'WEEKLY', lastCompletedAt: done })).toBe(true);
  });

  it('a "custom" routine, which has no schedule of its own, rests for the day once done', () => {
    at(new Date(2026, 11, 25, 9, 0));
    expect(isRoutineDueToday({ frequency: 'CUSTOM', lastCompletedAt: new Date(2026, 11, 25, 8, 0).toISOString() })).toBe(false);
    expect(isRoutineDueToday({ frequency: 'CUSTOM', lastCompletedAt: new Date(2026, 11, 24, 8, 0).toISOString() })).toBe(true);
  });
});

describe('isRoutineDueToday with a completion dated ahead', () => {
  afterEach(() => vi.useRealTimers());

  it('rests a routine done "tomorrow" (a traveller flying west), but not one stamped by a badly set clock', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 25, 12, 0));
    const stamped = (day: number) => ({ frequency: 'DAILY' as const, lastCompletedAt: new Date(2026, 11, day, 9, 0).toISOString() });
    expect(isRoutineDueToday(stamped(26))).toBe(false);
    expect(isRoutineDueToday(stamped(31))).toBe(true);
  });
});
