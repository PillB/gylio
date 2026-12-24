/**
 * Social plans on the real on-device database. A plan seen from a second tab was once written from that tab's stale
 * copy of its steps. Reminders are covered in features/reminders.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { announceDataChanged } from '../../../core/dataEvents';
import { ToastProvider } from '../../../core/context/ToastContext';

vi.mock('../../../core/hooks/useAccessibility', () => ({ default: () => ({ speak: vi.fn(), ttsEnabled: false }) }));

import useSocialPlans from './useSocialPlans';

const openTab = async () => {
  const tab = renderHook(() => useSocialPlans(), { wrapper: ToastProvider });
  await waitFor(() => expect(tab.result.current.loading).toBe(false));
  return tab;
};

describe('social plans in two tabs', () => {
  beforeEach(() => {
    localStorage.clear();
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
