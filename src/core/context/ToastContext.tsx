/**
 * ToastContext — lightweight global notification system.
 *
 * Research basis:
 * - Forgiving UX: undo/grace-period toasts reduce fear of mistakes (NN/g, 2024)
 * - Non-intrusive: bottom positioning, 4s default, auto-dismiss
 * - Accessibility: role="status" + aria-live="polite" for non-critical; "alert" for errors
 * - Duration: 4-6s optimal per research (long enough to read + act, short enough to not annoy)
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
} from 'react';
import { flushUnsaved } from '../device/localDatabase';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: string;
  message: string;
  type: ToastType;
  duration: number; // ms; Infinity keeps it until the person closes it
  action?: ToastAction;
}

interface ToastContextValue {
  toasts: ToastItem[];
  showToast: (opts: Omit<ToastItem, 'id'>) => string;
  dismissToast: (id: string) => void;
  /** Convenience: success toast with optional undo action */
  success: (message: string, action?: ToastAction, duration?: number) => string;
  /** Convenience: error toast (longer duration) */
  error: (message: string, duration?: number) => string;
  /** Convenience: info toast */
  info: (message: string, duration?: number) => string;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  // Mirrors `toasts` so showToast can read the current list without a side-effecting updater.
  const toastsRef = useRef<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    clearTimeout(timers.current[id]);
    delete timers.current[id];
    toastsRef.current = toastsRef.current.filter((t) => t.id !== id);
    setToasts(toastsRef.current);
  }, []);

  const showToast = useCallback(
    (opts: Omit<ToastItem, 'id'>): string => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const item: ToastItem = { ...opts, id };
      // Adding five tasks in a row used to stack five identical "Added to Today."
      // toasts, a 250px column over the page on a phone. A repeat of the same
      // message replaces the earlier toast instead, and its timer restarts.
      // Timers are cleared here, not inside the state updater, which must stay pure.
      const repeats = (t: ToastItem) => t.message === item.message && t.type === item.type && !t.action && !item.action;
      toastsRef.current.filter(repeats).forEach((t) => {
        clearTimeout(timers.current[t.id]);
        delete timers.current[t.id];
      });
      // Max 5 at once: the oldest passing message makes room first, so it never pushes out one that waits to be closed.
      const next = [...toastsRef.current.filter((t) => !repeats(t)), item];
      while (next.length > 5) {
        const passing = next.findIndex((t) => Number.isFinite(t.duration));
        next.splice(Math.max(passing, 0), 1);
      }
      toastsRef.current = next;
      setToasts(next);

      // setTimeout treats Infinity as zero, so a toast that stays gets no timer at all.
      if (!Number.isFinite(opts.duration)) return id;
      timers.current[id] = setTimeout(() => {
        toastsRef.current = toastsRef.current.filter((t) => t.id !== id);
        setToasts(toastsRef.current);
        delete timers.current[id];
      }, opts.duration);

      return id;
    },
    []
  );

  const success = useCallback(
    (message: string, action?: ToastAction, duration = 4500): string => {
      // "Added" and "saved" would be untrue while storage is full (StorageFullNotice says what is wrong).
      // A message that offers Undo still shows: the way back matters more than its wording.
      if (!action && !flushUnsaved()) return '';
      return showToast({ message, type: 'success', duration, action });
    },
    [showToast]
  );

  const error = useCallback(
    (message: string, duration = 6000): string =>
      showToast({ message, type: 'error', duration }),
    [showToast]
  );

  const info = useCallback(
    (message: string, duration = 4000): string =>
      showToast({ message, type: 'info', duration }),
    [showToast]
  );

  return (
    <ToastContext.Provider value={{ toasts, showToast, dismissToast, success, error, info }}>
      {children}
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within <ToastProvider>');
  return ctx;
}
