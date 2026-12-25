import { useEffect, useRef, type KeyboardEvent } from 'react';

/**
 * An inline editor replaces the card it edits, so the button that opened it is gone and, when the editor closes, so
 * is the editor: without help a keyboard or screen reader user lands at the top of the page both times. The editor
 * focuses its first field (useFocusOnMount); this puts focus back on the button that opened it.
 */
export const useReturnFocus = (openId: number | null, attribute: string) => {
  const previous = useRef(openId);
  useEffect(() => {
    const closed = previous.current;
    previous.current = openId;
    if (closed !== null && openId === null) document.querySelector<HTMLElement>(`[${attribute}="${closed}"]`)?.focus();
  }, [openId, attribute]);
};

export const useFocusOnMount = <T extends HTMLElement>() => {
  const ref = useRef<T>(null);
  useEffect(() => ref.current?.focus(), []);
  return ref;
};

/** Escape leaves an editor, but only from a field: on a button it may be closing a help bubble instead. */
export const escapeCancels = (cancel: () => void) => (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || event.defaultPrevented || !(event.target as HTMLElement).matches('input, select, textarea')) return;
  event.preventDefault();
  cancel();
};
