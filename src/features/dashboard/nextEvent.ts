import { eventSpan, nextDay, startOfDay } from '../calendar/utils/eventSpan';

type Timed = { startDate: string; endDate?: string | null };

/**
 * The event the daily view names: the next one still to start today, or, when there is none, one that is going on
 * now. An appointment used to vanish from the view the minute it began, also one that began the night before.
 */
export const nextEventToday = <T extends Timed>(events: T[], now: Date): T | null => {
  const tomorrow = nextDay(startOfDay(now));
  const open = events
    .flatMap((event) => {
      const span = eventSpan(event);
      return span && span.end > now && span.start < tomorrow ? [{ event, start: span.start }] : [];
    })
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  return (open.find(({ start }) => start >= now) ?? open[0])?.event ?? null;
};
