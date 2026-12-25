/**
 * Pauses account sync for one person on this device while their account is being deleted, so nothing is sent back
 * to the server after it was erased. Kept in storage so that other open tabs pause too, and so a deletion that was
 * interrupted stays paused until it is finished.
 */
import { useSyncExternalStore } from 'react';

export const HOLD_KEY = 'gylio:sync:hold';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** The person whose sync is paused, or null. */
export const heldUser = (): string | null => {
  try {
    return localStorage.getItem(HOLD_KEY);
  } catch {
    return null;
  }
};

export const holdSync = (userId: string): void => {
  localStorage.setItem(HOLD_KEY, userId);
  notify();
};

export const releaseSync = (): void => {
  localStorage.removeItem(HOLD_KEY);
  notify();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
};

export const useHeldUser = (): string | null => useSyncExternalStore(subscribe, heldUser);
