import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from './ToastContext';

const storage = vi.hoisted(() => ({ saved: true }));
vi.mock('../device/localDatabase', () => ({ flushUnsaved: () => storage.saved }));

afterEach(() => {
  cleanup();
  storage.saved = true;
});

let toast: ReturnType<typeof useToast>;
const Probe = () => {
  toast = useToast();
  return <>{toast.toasts.map((item) => <p key={item.id}>{item.message}</p>)}</>;
};
const show = () => render(<ToastProvider><Probe /></ToastProvider>);

describe('success messages when storage is full', () => {
  it('does not say something was saved', () => {
    show();
    storage.saved = false;
    act(() => { toast.success('Task added.'); });
    expect(screen.queryByText('Task added.')).toBeNull();
  });

  it('still offers Undo, and still shows errors', () => {
    show();
    storage.saved = false;
    act(() => {
      toast.success('Task deleted.', { label: 'Undo', onClick: () => undefined });
      toast.error('Something failed.');
    });
    expect(screen.getByText('Task deleted.')).toBeTruthy();
    expect(screen.getByText('Something failed.')).toBeTruthy();
  });

  it('says it as usual when the save worked', () => {
    show();
    act(() => { toast.success('Task added.'); });
    expect(screen.getByText('Task added.')).toBeTruthy();
  });
});
