/**
 * Keeps an erased account erased. For BLOCK_MS after `DELETE /api/me` the same sign-in gets no new account (another
 * device can still hold a valid token), and the daily cron removes anything an isolate that still remembered the
 * account wrote in the meantime, then forgets the deletion.
 */
import { sha256Hex } from './access';
import type { MeteredDb } from './db';
import type { Identity } from './identity';

/** Far longer than a session token lives, short enough that nobody is shut out for long. */
export const BLOCK_MS = 10 * 60_000;

const hashOf = (identity: Identity): Promise<string> => sha256Hex(`${identity.provider}\u0000${identity.subject}`);

export const markDeleted = async (db: MeteredDb, identity: Identity, userId: string, now = Date.now()): Promise<D1PreparedStatement> =>
  db.prepare('INSERT OR REPLACE INTO deleted_accounts (subjectHash, userId, deletedAt) VALUES (?, ?, ?)', await hashOf(identity), userId, now);

export const justDeleted = async (db: MeteredDb, identity: Identity, now: number): Promise<boolean> =>
  Boolean(await db.first('SELECT 1 AS found FROM deleted_accounts WHERE subjectHash = ? AND deletedAt > ?', await hashOf(identity), now - BLOCK_MS));

export const sweepDeleted = async (db: MeteredDb, now = Date.now()): Promise<void> => {
  const erased = 'SELECT userId FROM deleted_accounts';
  await db.batch([
    db.prepare(`DELETE FROM records WHERE userId IN (${erased})`),
    db.prepare(`DELETE FROM user_seq WHERE userId IN (${erased})`),
    db.prepare(`DELETE FROM feedback_reports WHERE userId IN (${erased})`),
    db.prepare('DELETE FROM deleted_accounts WHERE deletedAt <= ?', now - BLOCK_MS),
  ]);
};
