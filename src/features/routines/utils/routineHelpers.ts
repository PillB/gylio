import type { RoutineStep, RoutineFrequency } from './routineTypes';

export const createEmptyRoutineSteps = (count = 3): RoutineStep[] =>
  Array.from({ length: count }, () => ({ label: '', done: false }));

export const normalizeRoutineSteps = (steps: RoutineStep[]): RoutineStep[] =>
  steps
    .map((s) => ({ ...s, label: s.label.trim() }))
    .filter((s) => s.label.length > 0);

export const validateRoutineForm = (
  form: { title: string; steps: RoutineStep[] },
  t: (key: string) => string
): { title: string } => ({
  title: form.title.trim() ? '' : t('routines.errorTitleRequired'),
});

const padDatePart = (value: number) => String(value).padStart(2, '0');

/**
 * Returns a calendar-date key in the user's/device's local timezone.
 *
 * Routine completion is a human calendar concept, not a UTC timestamp. Using
 * `toISOString().slice(0, 10)` can move an evening completion into tomorrow for
 * users west of UTC (and into yesterday for some users east of UTC).
 */
export const formatLocalDateKey = (date: Date = new Date()): string =>
  `${date.getFullYear()}-${padDatePart(date.getMonth() + 1)}-${padDatePart(date.getDate())}`;

export const recentLocalDateKeys = (count = 21, now: Date = new Date()): string[] => {
  const safeCount = Math.max(0, Math.floor(count));
  return Array.from({ length: safeCount }, (_, index) => {
    const date = new Date(now);
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - (safeCount - 1 - index));
    return formatLocalDateKey(date);
  });
};

const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * The steps as they stand now: a tick lasts for the day it was made, or seven days for a weekly routine, and then
 * the step is open again. A tick saved before days were recorded counts from the routine's last completion.
 */
export const currentSteps = (
  routine: { frequency: RoutineFrequency; lastCompletedAt: string | null; steps: RoutineStep[] },
  now: Date = new Date(),
): RoutineStep[] => {
  const today = formatLocalDateKey(now);
  const lifetime = routine.frequency === 'WEEKLY' ? 7 : 1;
  const completedOn = routine.lastCompletedAt ? formatLocalDateKey(new Date(routine.lastCompletedAt)) : today;
  return routine.steps.map((step) =>
    step.done && daysBetween(step.checkedOn ?? completedOn, today) >= lifetime ? { label: step.label, done: false } : step,
  );
};

/**
 * By calendar day, like the steps: a weekly routine done on a Friday evening is due again the next Friday morning,
 * not at the same hour. "Custom" has no schedule of its own, so it rests for the day like a daily one.
 */
export const isRoutineDueToday = (routine: {
  frequency: RoutineFrequency;
  lastCompletedAt: string | null;
}): boolean => {
  if (!routine.lastCompletedAt) return true;
  const lifetime = routine.frequency === 'WEEKLY' ? 7 : 1;
  const days = daysBetween(formatLocalDateKey(new Date(routine.lastCompletedAt)), formatLocalDateKey());
  // A day ahead is travel across time zones. Further ahead is a wrong clock, which must not silence a routine for good.
  return days >= lifetime || days < -1;
};

export const formatTriggerTime = (triggerTime: string | null): string =>
  triggerTime ?? '';
