import { buildQuickTaskEventInput, buildSuggestedEventInput } from './eventConversions';
import { parseDateKey, stepDate, toDateKey } from './calendarDates';
import { buildScheduleSuggestions, type CalendarEventLike, type SchedulableTask } from './scheduleSuggestions';

/** The hours in which the calendar offers time for a task. */
export const PLANNING_HOURS = { dayStartHour: 8, dayEndHour: 20 };

/** How far "Convert to event" looks for room before it gives up and uses the current time. */
const DAYS_TO_SEARCH = 14;

/** What a task without a time guess or a focus preset is given, as before. */
const DEFAULT_MINUTES = 30;

type Input = {
  task: SchedulableTask;
  events: CalendarEventLike[];
  /** The day open in the calendar. A day already past counts as today. */
  selectedDate: string;
  now?: Date;
};

/** The minutes to add to local time to get UTC on that day. Read at noon: daylight saving changes before the morning. */
export const offsetOn = (dateKey: string): number => {
  const day = parseDateKey(dateKey) ?? new Date();
  day.setHours(12, 0, 0, 0);
  return day.getTimezoneOffset();
};

/**
 * The event for "Convert to event": the first free time from the open day on, long enough for the task and never in
 * the past. It used to start at the current minute, on top of whatever was already there.
 */
export const buildConvertedEventInput = ({ task, events, selectedDate, now = new Date() }: Input) => {
  const today = toDateKey(now);
  let day = selectedDate > today ? selectedDate : today;
  for (let searched = 0; searched < DAYS_TO_SEARCH; searched += 1) {
    const [slot] = buildScheduleSuggestions({
      tasks: [task],
      events,
      selectedDate: day,
      timezoneOffsetMinutes: offsetOn(day),
      notBefore: now,
      defaultDurationMinutes: DEFAULT_MINUTES,
      ...PLANNING_HOURS,
    });
    if (slot) return buildSuggestedEventInput(slot);
    day = stepDate(day, 'day', 1);
  }
  return buildQuickTaskEventInput(task, now);
};
