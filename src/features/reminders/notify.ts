/** The browser's own notifications. Every function answers rather than throws: a reminder must never break a screen. */
const supported = (): boolean => typeof Notification !== 'undefined';

/**
 * Asks for notification permission if the person has not answered yet. Call it straight from a button press:
 * Firefox and Safari ignore the question otherwise. Resolves false when notifications will not appear.
 */
export const askToNotify = async (): Promise<boolean> => {
  if (!supported()) return false;
  try {
    if (Notification.permission === 'default') await Notification.requestPermission();
  } catch {
    return false;
  }
  return Notification.permission === 'granted';
};

/** True when a system notification can appear without asking anyone anything. */
export const canNotify = (): boolean => supported() && Notification.permission === 'granted';

/**
 * Shows one notification. Phones only allow it through the service worker (`new Notification` throws there), so
 * that is tried first. `tag` makes the same reminder from two tabs appear once.
 */
export const showSystemNotification = async (title: string, options: NotificationOptions): Promise<boolean> => {
  if (!canNotify()) return false;
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration?.showNotification) await registration.showNotification(title, options);
    else new Notification(title, options);
    return true;
  } catch {
    return false;
  }
};
