/**
 * Device-only record of the time suggestion Gylio showed for a new task, whether it was taken, and what the person had
 * typed first. It never leaves the device (no sync, no analytics event) and exists for two reasons:
 * 1. Accepting a suggestion overwrites the task's estimate with the buffered value, so later "actual / estimate" ratios
 *    would be measured against the app's own number. `typedEstimateById` gives the person's own guess back.
 * 2. `scoreSuggestions` compares what was suggested with what the task really took, so the suggestion can be checked
 *    against real outcomes instead of simulated ones.
 */
export type SuggestionInfo = {
  typedMin: number;
  suggestedMin: number;
  ratio: number;
  basis: 'history' | 'default-buffer';
  accepted: boolean;
};
export type SuggestionRecord = SuggestionInfo & { taskId: number; at: string };

export const SUGGESTION_LOG_KEY = 'gylio:estimateLog';
export const MAX_RECORDS = 300;

const positive = (n: unknown): boolean => typeof n === 'number' && Number.isFinite(n) && n > 0;

const isRecord = (value: unknown): value is SuggestionRecord => {
  const r = value as Partial<SuggestionRecord> | null;
  if (!r || !Number.isInteger(r.taskId) || typeof r.accepted !== 'boolean' || typeof r.at !== 'string') return false;
  if (!positive(r.typedMin) || !positive(r.suggestedMin) || !Number.isFinite(r.ratio)) return false;
  return r.basis === 'history' || r.basis === 'default-buffer';
};

/** A damaged or foreign value is ignored record by record, never thrown. */
export const readSuggestionLog = (): SuggestionRecord[] => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SUGGESTION_LOG_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isRecord) : [];
  } catch {
    return [];
  }
};

/** Keeps the newest MAX_RECORDS. Returns false when storage refused, so the caller can ignore it: this is only a log. */
export const recordSuggestion = (taskId: number, info: SuggestionInfo, now: Date = new Date()): boolean => {
  const log = readSuggestionLog().filter((r) => r.taskId !== taskId);
  log.push({ ...info, taskId, at: now.toISOString() });
  try {
    localStorage.setItem(SUGGESTION_LOG_KEY, JSON.stringify(log.slice(-MAX_RECORDS)));
    return true;
  } catch {
    return false;
  }
};

export type TakenSuggestion = { typedMin: number; suggestedMin: number };

/**
 * What the person typed, for tasks where they then took the suggestion. The suggested time is kept so a later edit of
 * the task's estimate can be noticed: the typed time only stands in for the stored estimate while that estimate is still
 * the suggestion.
 */
export const typedEstimateById = (log: readonly SuggestionRecord[]): Map<number, TakenSuggestion> =>
  new Map(log.filter((r) => r.accepted).map((r) => [r.taskId, { typedMin: r.typedMin, suggestedMin: r.suggestedMin }]));

export type SuggestionScore = {
  n: number;
  acceptedShare: number;
  /** Share of tasks that finished within the suggested time, and within the typed time, for the same tasks. */
  withinSuggested: number;
  withinTyped: number;
  maeSuggestedMin: number;
  maeTypedMin: number;
};

/** Needs the actual minutes per task id (from the time log). Tasks with no actual time are left out, not counted as misses. */
export const scoreSuggestions = (log: readonly SuggestionRecord[], actualMinByTask: ReadonlyMap<number, number>): SuggestionScore | null => {
  const rows = log.flatMap((r) => {
    const actual = actualMinByTask.get(r.taskId);
    return actual && actual > 0 ? [{ r, actual }] : [];
  });
  if (!rows.length) return null;
  const n = rows.length;
  const sum = (f: (x: { r: SuggestionRecord; actual: number }) => number) => rows.reduce((s, x) => s + f(x), 0);
  return {
    n,
    acceptedShare: sum((x) => (x.r.accepted ? 1 : 0)) / n,
    withinSuggested: sum((x) => (x.actual <= x.r.suggestedMin ? 1 : 0)) / n,
    withinTyped: sum((x) => (x.actual <= x.r.typedMin ? 1 : 0)) / n,
    maeSuggestedMin: sum((x) => Math.abs(x.actual - x.r.suggestedMin)) / n,
    maeTypedMin: sum((x) => Math.abs(x.actual - x.r.typedMin)) / n,
  };
};

/** Fewer finished tasks than this and a share such as "6 of 10" is mostly luck, so Settings shows nothing yet. */
export const MIN_SCORED_TASKS = 10;

type FinishedTask = { id: number; status: string; timeLog?: ReadonlyArray<{ type: string; actualSeconds: number }> | null };

/** Actual minutes per finished task, in the same way the calibration counts them. */
export const actualMinutesByTask = (
  tasks: readonly FinishedTask[],
  minutesOf: (timeLog: FinishedTask['timeLog']) => number,
): Map<number, number> =>
  new Map(tasks.flatMap((task) => (task.status === 'completed' && minutesOf(task.timeLog) > 0 ? [[task.id, minutesOf(task.timeLog)] as const] : [])));
