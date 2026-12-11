/**
 * Analytics retention: a daily cron deletes analytics events older than ANALYTICS_RETENTION_DAYS.
 *
 * Why: analytics_events only ever grew. Nothing reads past 90 days (the dashboard's longest window), and D1's free
 * plan stops at 5 GB per database. The default of 365 days is the product owner's choice (Pablo, 11 Dec 2026), and the
 * privacy page states it: set ANALYTICS_RETENTION_DAYS at deploy to change it, and change the privacy page with it.
 *
 * Cost: D1 counts each deleted event as three rows written (the row and its two index entries). One run spends at
 * most MAX_WRITES_PER_RUN (10% of the free daily write allowance) and never more than is left before the usage meter
 * would shed sync, so the cleanup can never be what pauses someone's sync. It charges itself the larger of what D1
 * reports and three writes per row, because local D1 reports one. If the budget runs out, the backlog shrinks by that
 * much per run and the oldest rows go first, so nothing newer is ever deleted early.
 */
import type { MeteredDb } from './db';
import { usageState, writesLeftBeforeShed, type UsageEnv } from './usage';

export type RetentionEnv = { ANALYTICS_RETENTION_DAYS?: string };

export const DEFAULT_RETENTION_DAYS = 365;
/** Shorter than this would cut into the dashboard's 90-day window, so a smaller setting is raised to it. */
export const MIN_RETENTION_DAYS = 90;
export const ROWS_PER_CHUNK = 1_000;
export const MAX_WRITES_PER_RUN = 10_000;
/** The row plus its eventId and receivedAt index entries. */
export const WRITES_PER_ROW = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export const retentionDays = (env: RetentionEnv): number => {
  const parsed = Number(env.ANALYTICS_RETENTION_DAYS);
  if (env.ANALYTICS_RETENTION_DAYS === undefined || env.ANALYTICS_RETENTION_DAYS.trim() === '' || !Number.isInteger(parsed)) return DEFAULT_RETENTION_DAYS;
  return Math.max(MIN_RETENTION_DAYS, parsed);
};

// Oldest first through idx_analytics_received; the inner LIMIT keeps each statement small.
const DELETE_CHUNK = `DELETE FROM analytics_events WHERE eventId IN
  (SELECT eventId FROM analytics_events WHERE receivedAt < ? ORDER BY receivedAt LIMIT ?)`;

export type PruneResult = { skipped: 'shedding' | 'no meter' } | { deleted: number; cutoff: number; more: boolean };

// How many writes this run may spend: its own cap, or what is left before sync would be shed if that is less.
const runBudget = async (env: UsageEnv, db: MeteredDb): Promise<number | null> => {
  try {
    return Math.min(MAX_WRITES_PER_RUN, await writesLeftBeforeShed(env, db));
  } catch {
    return null;
  }
};

export const pruneAnalytics = async (env: RetentionEnv & UsageEnv, db: MeteredDb, now = Date.now()): Promise<PruneResult> => {
  if ((await usageState(env, db)) === 'shed') return { skipped: 'shedding' };
  const budget = await runBudget(env, db);
  if (budget === null) return { skipped: 'no meter' };
  const cutoff = now - retentionDays(env) * DAY_MS;
  const startWrites = db.writes;
  let deleted = 0;
  for (;;) {
    const spent = Math.max(db.writes - startWrites, deleted * WRITES_PER_ROW);
    const limit = Math.min(ROWS_PER_CHUNK, Math.floor((budget - spent) / WRITES_PER_ROW));
    if (limit < 1) return { deleted, cutoff, more: true };
    const changes = (await db.run(DELETE_CHUNK, cutoff, limit)).meta.changes ?? 0;
    deleted += changes;
    if (changes < limit) return { deleted, cutoff, more: false };
  }
};
