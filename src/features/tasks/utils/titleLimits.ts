import { FIELD_LIMITS } from '../../../core/utils/fieldLimits';

/** Longest task title the Worker accepts (worker/src/schemas.ts, tasks.title). The form stops at the same number. */
export const TASK_TITLE_MAX: number = FIELD_LIMITS.title;

/** A title short enough to sit inside a toast; the full title stays on the task. */
export const shortTitle = (title: string | undefined, max = 60): string => {
  const text = (title ?? '').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
};
