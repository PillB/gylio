/** Which reminders this device has already shown, so a reload or a second tab does not show them again. */
export const SHOWN_KEY = 'gylio:reminders:shown';

type Shown = { key: string; startsAt: number };

const KEEP_AFTER_START_MS = 24 * 60 * 60_000;

const read = (): Shown[] => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SHOWN_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((entry): entry is Shown => typeof entry?.key === 'string') : [];
  } catch {
    return [];
  }
};

/** Reminders that storage would not take, kept for as long as the page lives. */
const unsaved = new Set<string>();

export const shownKeys = (): Set<string> => new Set([...read().map((entry) => entry.key), ...unsaved]);

export const rememberShown = (key: string, startsAt: number, now: number): void => {
  const kept = read().filter((entry) => entry.startsAt > now - KEEP_AFTER_START_MS);
  try {
    localStorage.setItem(SHOWN_KEY, JSON.stringify([...kept, { key, startsAt }]));
  } catch {
    // Storage full or refused: without this the next check would show it again, every 20 seconds.
    unsaved.add(key);
  }
};
