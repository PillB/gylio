import React from 'react';
import { act, cleanup, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useReminderPermission } from './useReminderPermission';
import ToastStack from '../../components/atoms/Toast';
import { ToastProvider } from '../../core/context/ToastContext';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const stubNotification = (permission: string, answer = permission) => {
  const requestPermission = vi.fn(async () => {
    FakeNotification.permission = answer;
    return answer;
  });
  const FakeNotification = Object.assign(function () {}, { permission, requestPermission });
  vi.stubGlobal('Notification', FakeNotification);
  return requestPermission;
};

const ask = async (...args: [number | null, (string | null)?]) => {
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <ToastProvider>
      {children}
      <ToastStack />
    </ToastProvider>
  );
  const hook = renderHook(() => useReminderPermission(), { wrapper: Wrapper });
  await act(async () => { hook.result.current(...args); });
};

describe('asking to notify when a reminder is saved', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('asks an undecided person, and says nothing when they agree', async () => {
    const request = stubNotification('default', 'granted');
    await ask(30);
    expect(request).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('reminders.blocked')).toBeNull();
  });

  it('says so when notifications are off', async () => {
    const request = stubNotification('denied');
    await ask(0);
    expect(request).not.toHaveBeenCalled();
    expect(screen.getByText('reminders.blocked')).toBeTruthy();
  });

  it('leaves people alone when there is no reminder, or no time to count back from', async () => {
    const request = stubNotification('default');
    await ask(null);
    await ask(30, null);
    expect(request).not.toHaveBeenCalled();
    expect(screen.queryByText('reminders.blocked')).toBeNull();
  });
});
