import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from './ToastContext';

describe('a toast that stays until it is closed', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const open = () => renderHook(() => useToast(), { wrapper: ({ children }) => <ToastProvider>{children}</ToastProvider> });
  const messages = (hook: ReturnType<typeof open>) => hook.result.current.toasts.map((toast) => toast.message);

  it('is still there an hour later', () => {
    const hook = open();
    act(() => { hook.result.current.info('Dentist at 3', Number.POSITIVE_INFINITY); });
    act(() => { vi.advanceTimersByTime(60 * 60_000); });
    expect(messages(hook)).toEqual(['Dentist at 3']);
  });

  it('is not pushed out by the messages that come after it', () => {
    const hook = open();
    act(() => { hook.result.current.info('Dentist at 3', Number.POSITIVE_INFINITY); });
    act(() => { ['a', 'b', 'c', 'd', 'e', 'f'].forEach((text) => hook.result.current.info(text)); });
    expect(messages(hook)).toEqual(['Dentist at 3', 'c', 'd', 'e', 'f']);
  });
});
