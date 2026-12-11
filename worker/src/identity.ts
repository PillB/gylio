import type { MeteredDb } from './db';

export type Identity = { provider: string; subject: string };
/** Gylio's own person id, and the access grant the account was made with (null when sign-up was open, or for admins). */
export type Account = { userId: string; grantId: string | null };

const CACHE_MS = 60_000;
const cache = new Map<string, { account: Account; at: number }>();
const keyOf = (identity: Identity) => `${identity.provider}\u0000${identity.subject}`;

/**
 * Maps a sign-in identity to Gylio's own person id. Records are keyed by that id, never by the
 * provider's subject, so a later change of sign-in provider adds mapping rows and rewrites nothing.
 * The mapping never changes once made, so caching it per isolate is safe; the cache expires so an
 * erased account is not resurrected for long by an isolate that still remembers it.
 */
export const findAccount = async (db: MeteredDb, identity: Identity): Promise<Account | null> => {
  const hit = cache.get(keyOf(identity));
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.account;
  const row = await db.first<{ userId: string; grantId: string | null }>(
    'SELECT userId, grantId FROM identities WHERE provider = ? AND subject = ?',
    identity.provider,
    identity.subject,
  );
  if (!row) return null;
  const account = { userId: row.userId, grantId: row.grantId ?? null };
  cache.set(keyOf(identity), { account, at: Date.now() });
  return account;
};

/** Makes the account. Two first requests can race; the primary key lets one insert win, and both then read the winner. */
export const createAccount = async (db: MeteredDb, identity: Identity, grantId: string | null): Promise<Account> => {
  await db.run(
    'INSERT OR IGNORE INTO identities (provider, subject, userId, createdAt, grantId) VALUES (?, ?, ?, ?, ?)',
    identity.provider,
    identity.subject,
    crypto.randomUUID(),
    Date.now(),
    grantId,
  );
  const account = await findAccount(db, identity);
  if (!account) throw new Error('Identity could not be stored');
  return account;
};

/** Points an existing account at a new access grant, after its first one ended. The person id, and so their data, stay the same. */
export const rebindGrant = async (db: MeteredDb, identity: Identity, account: Account, grantId: string): Promise<Account> => {
  await db.run('UPDATE identities SET grantId = ? WHERE provider = ? AND subject = ?', grantId, identity.provider, identity.subject);
  const rebound = { ...account, grantId };
  cache.set(keyOf(identity), { account: rebound, at: Date.now() });
  return rebound;
};

export const forgetIdentities = (userId: string): void => {
  for (const [key, value] of cache) if (value.account.userId === userId) cache.delete(key);
};

export const resetIdentityCacheForTests = (): void => cache.clear();
