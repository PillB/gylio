/** The duration fields a task can carry. */
export type TimedTask = { estimateMin?: number | null; focusPresetMinutes?: number | null };

const positive = (value: number | null | undefined): number | null => {
  const numeric = Number(value);
  return value != null && Number.isFinite(numeric) && numeric > 0 ? Math.round(numeric) : null;
};

/**
 * How long to plan for a task. The person's own guess (estimateMin, set in "How long do you think it will take?")
 * comes first, because they wrote it for this task; then the task's focus preset; then the caller's default.
 * Calendar suggestions, "Convert to event" and the day plan all read this, so the three agree on one length.
 */
export const taskMinutes = (task: TimedTask, fallback: number): number =>
  positive(task.estimateMin) ?? positive(task.focusPresetMinutes) ?? fallback;
