/**
 * Social plans on the real on-device database, with the reminder module faked so what was scheduled and cancelled can
 * be read back. Three things that went wrong: a deleted plan's reminder still fired, a plan whose reminder was removed
 * kept the old one, and a plan seen from a second tab was written from that tab's stale copy of its steps.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { announceDataChanged } from '../../../core/dataEvents';

const reminders = vi.hoisted(() => {
  let next = 0;
  return {
    scheduled: [] as string[],
    cancelled: [] as string[],
    getPermissionsAsync: async () => ({ status: 'granted', granted: true }),
    requestPermissionsAsync: async () => ({ status: 'granted', granted: true }),
    scheduleNotificationAsync: async () => { const id = `n${++next}`; reminders.scheduled.push(id); return id; },
    cancelScheduledNotificationAsync: async (id: string) => { reminders.cancelled.push(id); },
  };
});
vi.mock('../../../core/device/reminders', () => reminders);
vi.mock('../../../core/hooks/useAccessibility', () => ({ default: () => ({ speak: vi.fn(), ttsEnabled: false }) }));

import useSocialPlans from './useSocialPlans';

const inTwoHours = () => new Date(Date.now() + 2 * 3600_000).toISOString();
const openTab = async () => {
  const tab = renderHook(() => useSocialPlans());
  await waitFor(() => expect(tab.result.current.loading).toBe(false));
  return tab;
};

describe('social plans and their reminders', () => {
  beforeEach(() => {
    localStorage.clear();
    reminders.scheduled.length = 0;
    reminders.cancelled.length = 0;
  });

  it('cancels the reminder when the plan is deleted', async () => {
    const tab = await openTab();
    let id = 0;
    await act(async () => { id = (await tab.result.current.addPlan({ title: 'Coffee with Ana', type: 'MEETUP', dateTime: inTwoHours(), reminderMinutesBefore: 30 }))!.id; });
    expect(reminders.scheduled, 'precondition: a reminder was scheduled').toHaveLength(1);
    await act(async () => { await tab.result.current.removePlan(id); });
    expect(reminders.cancelled).toEqual(reminders.scheduled);
  });

  it('cancels the old reminder when the person removes the reminder from the plan', async () => {
    const tab = await openTab();
    let id = 0;
    await act(async () => { id = (await tab.result.current.addPlan({ title: 'Coffee with Ana', type: 'MEETUP', dateTime: inTwoHours(), reminderMinutesBefore: 30 }))!.id; });
    await act(async () => { await tab.result.current.updatePlan(id, { reminderMinutesBefore: null }); });
    expect((await openTab()).result.current.plans[0].reminderMinutesBefore).toBeNull();
    expect(reminders.cancelled).toEqual(reminders.scheduled);
  });

  it('keeps a step the other tab ticked, and shows it without a reload', async () => {
    const first = await openTab();
    let id = 0;
    await act(async () => {
      id = (await first.result.current.addPlan({ title: 'Dinner', type: 'MEETUP', steps: [{ label: 'Book table', done: false }, { label: 'Text Ana', done: false }] }))!.id;
    });
    const second = await openTab();
    await act(async () => { await first.result.current.toggleStep(id, 0); });
    act(() => announceDataChanged());
    await waitFor(() => expect(second.result.current.plans[0].steps[0].done).toBe(true));
    await act(async () => { await second.result.current.toggleStep(id, 1); });
    expect((await openTab()).result.current.plans[0].steps.map((step) => step.done)).toEqual([true, true]);
  });
});
