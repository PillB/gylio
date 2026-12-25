import { useEffect, useRef } from 'react';

/** Focus on a part of the page, not a control: no ring, and it stops being focusable once left. */
const focusQuietly = (node: HTMLElement) => {
  if (!node.hasAttribute('tabindex')) {
    node.setAttribute('tabindex', '-1');
    node.style.outline = 'none';
    node.addEventListener(
      'blur',
      () => {
        node.removeAttribute('tabindex');
        node.style.outline = '';
      },
      { once: true }
    );
  }
  node.focus({ preventScroll: true });
};

const ancestorsWithin = (node: HTMLElement, root: HTMLElement) => {
  const trail: HTMLElement[] = [];
  for (let parent = node.parentElement; parent && root.contains(parent); parent = parent.parentElement) trail.push(parent);
  return trail;
};

const focusIsLost = () => !document.activeElement || document.activeElement === document.body;

const watch = (root: HTMLElement) => {
  let last: HTMLElement | null = null;
  let trail: HTMLElement[] = [];
  const remember = (event: FocusEvent) => {
    last = event.target as HTMLElement;
    trail = ancestorsWithin(last, root);
  };
  // Focus left on purpose (a click on blank space): nothing to rescue if that control is removed later.
  const forget = (event: FocusEvent) => {
    const left = event.target as HTMLElement;
    queueMicrotask(() => {
      if (left === last && left.isConnected && document.activeElement !== left) last = null;
    });
  };
  const observer = new MutationObserver(() => {
    if (!last || last.isConnected || !focusIsLost()) return;
    const home = trail.find((node) => node.isConnected);
    last = null;
    if (home) focusQuietly(home);
  });
  root.addEventListener('focusin', remember);
  root.addEventListener('focusout', forget);
  observer.observe(root, { childList: true, subtree: true });
  return () => {
    observer.disconnect();
    root.removeEventListener('focusin', remember);
    root.removeEventListener('focusout', forget);
  };
};

/**
 * A control that removes itself (Delete, Cancel, Next, Convert, a row that moves) takes focus with it, and the
 * browser drops a keyboard or screen reader user at the top of the page. This puts them on the nearest part of the
 * screen that is still there, so the next Tab carries on from where they were. It never focuses another control:
 * a second Enter must not delete the next item. Put the ref on an element that outlives every screen.
 */
export const useFocusRescue = <T extends HTMLElement>() => {
  const ref = useRef<T>(null);
  useEffect(() => (ref.current ? watch(ref.current) : undefined), []);
  return ref;
};
