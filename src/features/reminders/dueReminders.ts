/**
 * Which reminders are due now. Pure: the clock and what was already shown come in as arguments.
 *
 * Asking this every few seconds replaces one long timer per reminder. A browser timer set more than 24.8 days
 * ahead fires at once, a reload forgot every timer, and a deleted or moved event kept its old one.
 */
export type ReminderKind = 'event' | 'social';

export type ReminderSource = {
  kind: ReminderKind;
  id: number;
  title: string;
  /** Local date and time, as the date and time fields write it. */
  start: string | null | undefined;
  minutesBefore: number | null | undefined;
};

export type DueReminder = { key: string; kind: ReminderKind; id: number; title: string; startsAt: number };

/** A reminder that could not be shown in time (app closed, computer asleep) is still shown this long after the start. */
export const LATE_GRACE_MS = 5 * 60_000;

const startOf = (value: string | null | undefined): number | null => {
  // A date with no time would be read as midnight in UTC, the wrong day west of Greenwich.
  if (!value || !value.includes('T')) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
};

const dueOne = (source: ReminderSource, now: number): DueReminder | null => {
  const startsAt = startOf(source.start);
  const minutes = source.minutesBefore;
  if (startsAt === null || minutes === null || minutes === undefined || minutes < 0) return null;
  if (now < startsAt - minutes * 60_000 || now > startsAt + LATE_GRACE_MS) return null;
  // The time is part of the key, so moving an event or changing its reminder asks again.
  const key = `${source.kind}:${source.id}:${source.start}:${minutes}`;
  return { key, kind: source.kind, id: source.id, title: source.title, startsAt };
};

export const dueReminders = (sources: ReminderSource[], now: number, shown: ReadonlySet<string>): DueReminder[] =>
  sources.flatMap((source) => {
    const due = dueOne(source, now);
    return due && !shown.has(due.key) ? [due] : [];
  });
