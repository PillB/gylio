/**
 * The sign-in gate: who gets an account, and who keeps using one while sign-up is closed (rules in access.ts).
 *
 *   sign-up open           anyone signed in gets an account.
 *   sign-up closed         an admin (ADMIN_SUBJECTS), or someone with a live access grant for their sign-in subject
 *                          or the email in their session token, gets an account; everyone else gets 503 SIGNUP_CLOSED
 *                          and nothing is stored for them.
 *   closed, made by grant  works while that grant is live. After a revoke or expiry, a newer live grant for the same
 *                          subject or email takes its place (same account, same data); with none, 403 ACCESS_ENDED.
 *
 * A grant's liveness is cached per isolate for a minute, so a revoke takes up to a minute to reach every request.
 */
import { AuthError } from './auth';
import type { MeteredDb } from './db';
import { justDeleted } from './deleted';
import { createAccount, findAccount, rebindGrant, type Account } from './identity';
import { LIVE, targetsOf } from './access';

const CACHE_MS = 60_000;
const liveness = new Map<string, { live: boolean; at: number }>();

export type GateIdentity = { provider: string; subject: string; email?: string };
export type GatePolicy = { signupOpen: boolean; isAdmin: boolean };

const liveGrantFor = async (db: MeteredDb, identity: GateIdentity, now: number): Promise<string | null> => {
  const targets = await targetsOf(identity);
  const row = await db.first<{ id: string }>(
    `SELECT id FROM access_grants WHERE target IN (${targets.map(() => '?').join(', ')}) AND ${LIVE} ORDER BY createdAt LIMIT 1`,
    ...targets,
    now,
  );
  return row?.id ?? null;
};

const grantIsLive = async (db: MeteredDb, grantId: string, now: number): Promise<boolean> => {
  const hit = liveness.get(grantId);
  if (hit && now - hit.at < CACHE_MS) return hit.live;
  const row = await db.first<{ id: string }>(`SELECT id FROM access_grants WHERE id = ? AND ${LIVE}`, grantId, now);
  liveness.set(grantId, { live: Boolean(row), at: now });
  return Boolean(row);
};

const admit = async (db: MeteredDb, identity: GateIdentity, policy: GatePolicy, now: number): Promise<Account> => {
  if (policy.signupOpen || policy.isAdmin) return createAccount(db, identity, null);
  const grantId = await liveGrantFor(db, identity, now);
  if (!grantId) throw new AuthError(503, 'SIGNUP_CLOSED', 'Sign-up is not open yet');
  return createAccount(db, identity, grantId);
};

// An account made through a grant that has ended: let it in again only if a newer grant covers the same person.
const renew = async (db: MeteredDb, identity: GateIdentity, account: Account, now: number): Promise<Account> => {
  const grantId = await liveGrantFor(db, identity, now);
  if (!grantId) throw new AuthError(403, 'ACCESS_ENDED', 'Your access has ended. Ask the person who invited you to renew it.');
  return rebindGrant(db, identity, account, grantId);
};

export const passGate = async (db: MeteredDb, identity: GateIdentity, policy: GatePolicy, now = Date.now()): Promise<Account> => {
  const account = await findAccount(db, identity);
  if (!account) {
    if (await justDeleted(db, identity, now)) throw new AuthError(403, 'ACCOUNT_DELETED', 'This account was deleted.');
    return admit(db, identity, policy, now);
  }
  if (policy.signupOpen || policy.isAdmin || !account.grantId || (await grantIsLive(db, account.grantId, now))) return account;
  return renew(db, identity, account, now);
};

/** After a revoke, this isolate stops letting that grant in at once; others follow within a minute. */
export const forgetGrant = (grantId: string): void => {
  liveness.delete(grantId);
};

export const resetGateCacheForTests = (): void => liveness.clear();
