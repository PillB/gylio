import { useEffect } from 'react';

const APP_TITLE = 'GYLIO – Get Your Life In Order';

/** The screen's own name, for a tab whose title something else has borrowed (the running-clock title). */
export const pageTitle = (otherwise: string) => document.documentElement.dataset.pageTitle ?? otherwise;

/**
 * Names the browser tab after the screen on show (WCAG 2.4.2), so tabs, history and screen readers can tell
 * Tasks from Budget. A running clock in the title is left alone; it restores this name when it stops.
 */
export const usePageTitle = (name: string | undefined) => {
  useEffect(() => {
    const title = name ? `${name} · GYLIO` : APP_TITLE;
    document.documentElement.dataset.pageTitle = title;
    if (!document.title.startsWith('⏱')) document.title = title;
    return () => {
      delete document.documentElement.dataset.pageTitle;
      if (!document.title.startsWith('⏱')) document.title = APP_TITLE;
    };
  }, [name]);
};
