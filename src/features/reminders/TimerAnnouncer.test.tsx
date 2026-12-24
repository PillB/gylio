import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TimerAnnouncer, { phaseThatEnded } from './TimerAnnouncer';
import ToastStack from '../../components/atoms/Toast';
import { ToastProvider } from '../../core/context/ToastContext';
import { DEFAULT_TIMER_SETTINGS, IDLE, timerReducer, type TimerAction, type TimerMachine } from '../../core/context/timerMachine';

const timer = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../../core/context/TaskTimerContext', () => ({ useTaskTimer: () => ({ activeTimer: timer.current }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const settings = DEFAULT_TIMER_SETTINGS;
const T0 = Date.parse('2026-10-05T10:00:00Z');
const minutes = (n: number) => T0 + n * 60_000;
// The states come from the real timer, so this test follows it when the timer changes.
const step = (machine: TimerMachine, action: TimerAction) => timerReducer(machine, action);
const started = step(IDLE, { type: 'start', taskId: 1, now: T0, settings });
const onBreak = step(started, { type: 'tick', now: minutes(25), settings });
const afterBreak = step(onBreak, { type: 'tick', now: minutes(30), settings });

describe('phaseThatEnded', () => {
  it('knows a focus block that ran out, and a break that ran out', () => {
    expect(phaseThatEnded(started.timer, onBreak.timer, minutes(25))).toBe('focus');
    expect(phaseThatEnded(onBreak.timer, afterBreak.timer, minutes(30))).toBe('break');
  });

  it('says nothing for a skip, a stop, a pause, a new run or an ordinary tick', () => {
    const skipped = step(started, { type: 'skip', now: minutes(5), settings });
    expect(phaseThatEnded(started.timer, skipped.timer, minutes(5)), 'skipped focus').toBeNull();
    const skippedBreak = step(onBreak, { type: 'skip', now: minutes(26), settings });
    expect(phaseThatEnded(onBreak.timer, skippedBreak.timer, minutes(26)), 'skipped break').toBeNull();
    expect(phaseThatEnded(started.timer, null, minutes(5)), 'stopped').toBeNull();
    const paused = step(started, { type: 'pause', now: minutes(5), settings });
    expect(phaseThatEnded(started.timer, paused.timer, minutes(5)), 'paused').toBeNull();
    const again = step(onBreak, { type: 'start', taskId: 2, now: minutes(26), settings });
    expect(phaseThatEnded(onBreak.timer, again.timer, minutes(26)), 'new run').toBeNull();
    const ticked = step(started, { type: 'tick', now: minutes(1), settings });
    expect(phaseThatEnded(started.timer, ticked.timer, minutes(1)), 'tick').toBeNull();
  });
});

describe('TimerAnnouncer', () => {
  afterEach(cleanup);

  it('tells the person once when the focus block runs out', () => {
    const tree = () => (
      <ToastProvider>
        <TimerAnnouncer />
        <ToastStack />
      </ToastProvider>
    );
    timer.current = started.timer;
    const view = render(tree());
    expect(screen.queryByText('reminders.focusDone')).toBeNull();
    timer.current = onBreak.timer;
    view.rerender(tree());
    view.rerender(tree());
    expect(screen.getAllByText('reminders.focusDone')).toHaveLength(1);
  });
});
