/**
 * Two tabs of the app share one on-device database. A routine tab left open overnight still holds yesterday's copy:
 * pressing "done" there wrote its stale completion log back, dropping a day the other tab had recorded, and it never
 * showed the other tab's change at all. These tests stand two screens (two hook instances) in for two tabs, on the
 * real database, and announce the other tab's save the way the browser's `storage` event does.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { announceDataChanged } from '../../../core/dataEvents';
import useRoutines from './useRoutines';

const openTab = async () => {
  const tab = renderHook(() => useRoutines());
  await waitFor(() => expect(tab.result.current.loading).toBe(false));
  return tab;
};

describe('a routine seen from two tabs', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 2, 9, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('keeps both days when the older tab finishes the routine on a later day', async () => {
    const first = await openTab();
    await act(async () => { await first.result.current.addRoutine({ title: 'Morning stretch' }); });
    const id = first.result.current.routines[0].id;
    const second = await openTab();

    await act(async () => { await first.result.current.completeRoutine(id); }); // Monday, in the first tab
    vi.setSystemTime(new Date(2026, 10, 3, 9, 0));
    await act(async () => { await second.result.current.completeRoutine(id); }); // Tuesday, in the tab that never saw Monday

    const saved = await openTab();
    expect(saved.result.current.routines[0].completionLog.sort()).toEqual(['2026-11-02', '2026-11-03']);
  });

  it('keeps a step the other tab ticked when this tab ticks a different one', async () => {
    const first = await openTab();
    await act(async () => {
      await first.result.current.addRoutine({ title: 'Evening', steps: [{ label: 'Tidy desk', done: false }, { label: 'Pack bag', done: false }] });
    });
    const id = first.result.current.routines[0].id;
    const second = await openTab();

    await act(async () => { await first.result.current.toggleStep(id, 0); });
    await act(async () => { await second.result.current.toggleStep(id, 1); });

    const saved = await openTab();
    expect(saved.result.current.routines[0].steps.map((step) => step.done)).toEqual([true, true]);
  });

  it('shows what the other tab saved without a reload', async () => {
    const first = await openTab();
    await act(async () => { await first.result.current.addRoutine({ title: 'Morning stretch' }); });
    const id = first.result.current.routines[0].id;
    const second = await openTab();

    await act(async () => { await first.result.current.completeRoutine(id); });
    expect(second.result.current.routines[0].completionLog, 'precondition: the second tab has not heard yet').toEqual([]);
    act(() => announceDataChanged());
    await waitFor(() => expect(second.result.current.routines[0].completionLog).toEqual(['2026-11-02']));
  });
});
