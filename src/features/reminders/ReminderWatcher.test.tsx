/**
 * The watcher on the real on-device database: what a person would see, and what the browser is asked to show.
 */
import React from 'react';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ReminderWatcher, { CHECK_EVERY_MS } from './ReminderWatcher';
import ToastStack from '../../components/atoms/Toast';
import { ToastProvider } from '../../core/context/ToastContext';
import useDB from '../../core/hooks/useDB';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { title?: string }) => (values?.title ? `${key} ${values.title}` : key),
    i18n: { language: 'en' },
  }),
}));
vi.mock('../../core/hooks/useAccessibility', () => ({ default: () => ({ ttsEnabled: false }) }));

const notified: { title: string; options?: NotificationOptions }[] = [];
class FakeNotification {
  static permission = 'granted';
  constructor(title: string, options?: NotificationOptions) {
    notified.push({ title, options });
  }
}

const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(10); });
const passTime = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

const open = async () => {
  const view = render(
    <ToastProvider>
      <ReminderWatcher />
      <ToastStack />
    </ToastProvider>,
  );
  await settle();
  return view;
};

const database = async () => {
  const hook = renderHook(() => useDB());
  await settle();
  return hook.result;
};

describe('ReminderWatcher', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-05T14:00'));
    localStorage.clear();
    notified.length = 0;
    vi.stubGlobal('Notification', FakeNotification);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows a calendar reminder when its time comes, once, also after a reload', async () => {
    const db = await database();
    await act(async () => { await db.current.insertEvent('Dentist', null, '2026-10-05T15:00', null, null, null, 30); });
    const first = await open();
    expect(screen.queryByText(/Dentist/)).toBeNull();

    await passTime(31 * 60_000);
    expect(screen.getByText(/reminders\.eventTitle: reminders\.body Dentist/)).toBeTruthy();
    expect(notified.map((n) => n.title)).toEqual(['reminders.eventTitle']);

    first.unmount();
    await open();
    await passTime(CHECK_EVERY_MS * 3);
    expect(notified, 'shown again after a reload').toHaveLength(1);
  });

  it('still shows the reminder inside the app when notifications are off', async () => {
    FakeNotification.permission = 'denied';
    const db = await database();
    await act(async () => { await db.current.insertEvent('Call mum', null, '2026-10-05T14:05', null, null, null, 10); });
    await open();
    expect(screen.getByText(/Call mum/)).toBeTruthy();
    expect(notified).toEqual([]);
    FakeNotification.permission = 'granted';
  });

  it('keeps a reminder for later while the tab is hidden and notifications are off', async () => {
    FakeNotification.permission = 'denied';
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const db = await database();
    await act(async () => { await db.current.insertEvent('Standup', null, '2026-10-05T14:05', null, null, null, 10); });
    await open();
    expect(screen.queryByText(/Standup/)).toBeNull();

    visibility.mockReturnValue('visible');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(10); });
    expect(screen.getByText(/Standup/)).toBeTruthy();
    visibility.mockRestore();
    FakeNotification.permission = 'granted';
  });

  it('shows nothing for a social plan that was deleted or had its reminder removed', async () => {
    const db = await database();
    let deleted = 0;
    let quiet = 0;
    await act(async () => {
      deleted = (await db.current.insertSocialPlan('Coffee', 'MEETUP', '2026-10-05T15:00', [], 30, 'LOW', null, null, null)).id;
      quiet = (await db.current.insertSocialPlan('Walk', 'MEETUP', '2026-10-05T15:00', [], 30, 'LOW', null, null, null)).id;
      await db.current.insertSocialPlan('Lunch', 'MEETUP', '2026-10-05T15:00', [], 30, 'LOW', null, null, null);
    });
    await open();
    await act(async () => {
      await db.current.deleteSocialPlan(deleted);
      await db.current.updateSocialPlan(quiet, { reminderMinutesBefore: null });
    });
    await passTime(31 * 60_000);
    expect(notified.map((n) => n.options?.body)).toEqual(['reminders.body Lunch']);
  });

  it('shows a reminder once when the browser will not store that it was shown', async () => {
    const db = await database();
    await act(async () => { await db.current.insertEvent('Physio', null, '2026-10-05T14:10', null, null, null, 30); });
    const store = Storage.prototype.setItem;
    const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === 'gylio:reminders:shown') throw new DOMException('full', 'QuotaExceededError');
      store.call(this, key, value);
    });
    await open();
    await passTime(CHECK_EVERY_MS * 3);
    expect(notified).toHaveLength(1);
    refused.mockRestore();
  });
});
