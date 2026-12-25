import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REMOVE_ON_LOAD_KEY } from '../../core/account/removeDeviceData';
import { HOLD_KEY } from '../../core/sync/hold';
import DeleteAccountCard, { SETTLE_MS } from './DeleteAccountSection';

const calls: string[] = [];
const clerk = { user: { deleteSelfEnabled: true, delete: vi.fn(async () => void calls.push('sign-in')) } };
vi.mock('@clerk/clerk-react', () => ({ useUser: () => clerk, useReverification: (fetcher: () => Promise<unknown>) => fetcher }));
const auth = { userId: 'user_a' as string | null, clerkEnabled: true };
vi.mock('../../core/context/AuthContext', () => ({ useAppAuth: () => auth }));
vi.mock('../../core/sync/flag', () => ({ syncEnabled: () => true }));
vi.mock('../../core/utils/authToken', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
vi.mock('./download', () => ({ downloadDataFile: vi.fn() }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }));
vi.mock('../../core/context/ThemeContext', async () => {
  const { themes } = await import('../../core/themes');
  return { useTheme: () => ({ theme: themes.light }) };
});
vi.mock('../../core/hooks/useAccessibility', () => ({ default: () => ({ speak: () => undefined }) }));

const erase = vi.fn(async (url: string, _init?: RequestInit) => {
  if (String(url).includes('/api/analytics/events')) return new Response(null, { status: 202 });
  // Sync must already be paused when the server is erased, or it would send everything back.
  calls.push(`erase held=${localStorage.getItem(HOLD_KEY)}`);
  return new Response(null, { status: 204 });
});
let replace: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  calls.length = 0;
  clerk.user.deleteSelfEnabled = true;
  vi.stubGlobal('fetch', erase);
  replace = vi.fn();
  Object.defineProperty(window, 'location', { value: { ...window.location, replace }, writable: true, configurable: true });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const confirmAndDelete = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'account.delete.open' }));
  fireEvent.click(screen.getByRole('checkbox'));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'account.delete.confirm' }));
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
  });
};

describe('deleting the account from Settings', () => {
  it('does nothing until the person has ticked that it cannot be undone', () => {
    render(<DeleteAccountCard />);
    fireEvent.click(screen.getByRole('button', { name: 'account.delete.open' }));
    const confirm = screen.getByRole('button', { name: 'account.delete.confirm' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(confirm);
    fireEvent.click(screen.getByRole('button', { name: 'account.signOut.cancel' }));
    expect(erase).not.toHaveBeenCalled();
    expect(clerk.user.delete).not.toHaveBeenCalled();
    expect(localStorage.getItem(HOLD_KEY)).toBeNull();
  });

  it('pauses sync, erases the server, removes the sign-in, then clears this device', async () => {
    render(<DeleteAccountCard />);
    await confirmAndDelete();
    expect(calls).toEqual(['erase held=user_a', 'sign-in']);
    expect(erase.mock.calls[0][1]).toMatchObject({ method: 'DELETE' });
    expect(localStorage.getItem(REMOVE_ON_LOAD_KEY)).toBe('user_a');
    expect(replace).toHaveBeenCalledWith('/sign-in');
  });

  it('keeps everything and lets sync carry on when the server cannot be erased', async () => {
    erase.mockResolvedValueOnce(new Response(null, { status: 500 }));
    render(<DeleteAccountCard />);
    await confirmAndDelete();
    expect(screen.getByRole('alert').textContent).toBe('account.delete.failed');
    expect(clerk.user.delete).not.toHaveBeenCalled();
    expect(localStorage.getItem(HOLD_KEY)).toBeNull();
    expect(localStorage.getItem(REMOVE_ON_LOAD_KEY)).toBeNull();
  });

  it('stays paused and offers to finish when the data is gone but the sign-in would not go', async () => {
    clerk.user.delete.mockRejectedValueOnce(new Error('cancelled'));
    render(<DeleteAccountCard />);
    await confirmAndDelete();
    expect(screen.getByRole('alert').textContent).toBe('account.delete.signInLeft');
    expect(localStorage.getItem(HOLD_KEY)).toBe('user_a');
    expect(localStorage.getItem(REMOVE_ON_LOAD_KEY)).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'account.delete.finish' }));
      await vi.advanceTimersByTimeAsync(SETTLE_MS);
    });
    expect(localStorage.getItem(REMOVE_ON_LOAD_KEY)).toBe('user_a');
  });

  const finish = async () => {
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'account.delete.finish' }));
      await vi.advanceTimersByTimeAsync(SETTLE_MS);
    });
  };
  const steps = () =>
    JSON.parse(localStorage.getItem('analytics:queue') ?? '[]')
      .filter((event: { name: string }) => event.name === 'account_delete')
      .map((event: { props: { step: string } }) => event.props.step);

  it('stays paused when finishing fails, because the server was already erased', async () => {
    clerk.user.delete.mockRejectedValueOnce(new Error('cancelled'));
    render(<DeleteAccountCard />);
    await confirmAndDelete();
    erase.mockResolvedValueOnce(new Response(null, { status: 500 }));
    await finish();
    expect(localStorage.getItem(HOLD_KEY)).toBe('user_a');
    expect(screen.getByRole('alert').textContent).toBe('account.delete.stillUnfinished');
    expect(screen.getByRole('button', { name: 'account.delete.finish' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'account.delete.open' })).toBeNull();
  });

  it('stays paused when a deletion left unfinished before a reload fails again', async () => {
    localStorage.setItem(HOLD_KEY, 'user_a');
    erase.mockRejectedValueOnce(new TypeError('offline'));
    render(<DeleteAccountCard />);
    await finish();
    expect(localStorage.getItem(HOLD_KEY)).toBe('user_a');
    expect(screen.getByRole('button', { name: 'account.delete.finish' })).toBeTruthy();
  });

  it('counts the question, a change of mind, and where an attempt ended', async () => {
    clerk.user.delete.mockRejectedValueOnce(new Error('cancelled'));
    render(<DeleteAccountCard />);
    fireEvent.click(screen.getByRole('button', { name: 'account.delete.open' }));
    fireEvent.click(screen.getByRole('button', { name: 'account.signOut.cancel' }));
    await confirmAndDelete();
    expect(steps()).toEqual(['asked', 'cancelled', 'asked', 'started', 'sign_in_left']);
  });

  it('sends the count of a finished deletion before this device clears its queue', async () => {
    render(<DeleteAccountCard />);
    await confirmAndDelete();
    const sent = erase.mock.calls
      .filter(([url]) => String(url).includes('/api/analytics/events'))
      .flatMap(([, init]) => JSON.parse(String(init?.body)).events);
    expect(sent.map((event: { props?: { step?: string } }) => event.props?.step)).toContain('deleted');
  });

  it('offers email instead when the sign-in provider does not let people delete themselves', () => {
    clerk.user.deleteSelfEnabled = false;
    render(<DeleteAccountCard />);
    expect(screen.getByText('account.delete.byEmail')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
