import { parseDateTime } from './eventForm';

/** An event that runs longer than this is shown on its first days only, so one typo cannot fill the calendar. */
const MAX_DAYS = 62;

type Timed = { startDate: string; endDate?: string | null };

export type Span = { start: Date; end: Date };

/** When an event starts and ends. Without a usable end it lasts an hour. Null without a usable start. */
export const eventSpan = (event: Timed): Span | null => {
  const start = parseDateTime(event.startDate);
  if (!start) return null;
  const given = parseDateTime(event.endDate ?? null);
  const end = given && given > start ? given : new Date(start.getTime() + 60 * 60_000);
  return { start, end };
};

export const startOfDay = (date: Date): Date => new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const nextDay = (date: Date): Date => new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);

/** Every local day the event touches. One that ends exactly at midnight does not touch the day after. */
export const daysCovered = (event: Timed): Date[] => {
  const span = eventSpan(event);
  if (!span) return [];
  const days: Date[] = [];
  for (let day = startOfDay(span.start); day < span.end && days.length < MAX_DAYS; day = nextDay(day)) days.push(day);
  return days;
};
