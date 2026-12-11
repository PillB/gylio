/**
 * Analytics retention: a daily cron deletes analytics events older than ANALYTICS_RETENTION_DAYS.
 *
 * Why: analytics_events only ever grew. Nothing reads past 90 days (the dashboard's longest window), and D1's free
 * plan stops at 5 GB per database. The default of 365 days is the product owner's choice (Pablo, 11 Dec 2026), and the
 * privacy page states it: set ANALYTICS_RETENTION_DAYS at deploy to change it, and change the privacy page with it.
 *
 * Cost: deletes are chunked so one run writes at most MAX_ROWS_PER_RUN rows (10% of the free daily write
 * allowance) and never runs while the usage meter is shedding sync. If more than that arrives per day, the backlog
 * shrinks by that much per run and the oldest rows go first, so nothing newer is ever deleted early.
 */
import type { MeteredDb } from './db';
import { usageState, type UsageEnv } from './usage';

export type RetentionEnv = { ANALYTICS_RETENTION_DAYS?: string };

export const DEFAULT_RETENTION_DAYS = 365;
/** Shorter than this would cut into the dashboard's 90-day window, so a smaller setting is raised to it. */
export const MIN_RETENTION_DAYS = 90;
export const ROWS_PER_CHUNK = 1_000;
export const MAX_ROWS_PER_RUN = 10_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const retentionDays = (env: RetentionEnv): number => {
  const parsed = Number(env.ANALYTICS_RETENTION_DAYS);
  if (env.ANALYTICS_RETENTION_DAYS === undefined || env.ANALYTICS_RETENTION_DAYS.trim() === '' || !Number.isInteger(parsed)) return DEFAULT_RETENTION_DAYS;
  return Math.max(MIN_RETENTION_DAYS, parsed);
};

// Oldest first through idx_analytics_received; the inner LIMIT keeps each statement small.
const DELETE_CHUNK = `DELETE FROM analytics_events WHERE eventId IN
  (SELECT eventId FROM analytics_events WHERE receivedAt < ? ORDER BY receivedAt LIMIT ?)`;

export type PruneResult = { skipped: 'shedding' } | { deleted: number; cutoff: number; more: boolean };

export const pruneAnalytics = async (env: RetentionEnv & UsageEnv, db: MeteredDb, now = Date.now()): Promise<PruneResult> => {
  if ((await usageState(env, db)) === 'shed') return { skipped: 'shedding' };
  const cutoff = now - retentionDays(env) * DAY_MS;
  let deleted = 0;
  while (deleted < MAX_ROWS_PER_RUN) {
    const changes = (await db.run(DELETE_CHUNK, cutoff, ROWS_PER_CHUNK)).meta.changes ?? 0;
    deleted += changes;
    if (changes < ROWS_PER_CHUNK) return { deleted, cutoff, more: false };
  }
  return { deleted, cutoff, more: true };
};
