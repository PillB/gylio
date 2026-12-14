/**
 * Whether the person signed in has Pro on the Cloudflare Worker, after PyArcana's entitlement (workers/billing/src/
 * entitlement.mjs). The Worker takes no payments, so Pro comes from two places only:
 *
 *   admin                 always Pro, with no end (ADMIN_SUBJECTS, set at deploy).
 *   a live grant, pro = 1 Pro until the grant ends; with several, until the last one ends, or no end if any has none.
 *
 * A grant names the person by sign-in subject, or by the email in their session token (access.ts). Revoking the grant,
 * or letting it end, ends Pro at once, because this is read fresh on every call. The answer has the same shape as the
 * legacy server's /api/billing/entitlement, so the app reads both the same way; trial and subscription stay empty.
 */
import type { MeteredDb } from './db';
import { LIVE, targetsOf } from './access';

export type EntitlementAnswer = {
  plan: 'pro' | 'free';
  source: 'gift' | null;
  expiresAt: string | null;
  renews: false;
  isAdmin: boolean;
  trial: { eligible: false; endsAt: null };
  subscription: null;
};

const answer = (pro: boolean, expiresAt: number | null, isAdmin: boolean): EntitlementAnswer => ({
  plan: pro ? 'pro' : 'free',
  source: pro && !isAdmin ? 'gift' : null,
  expiresAt: pro && expiresAt !== null ? new Date(expiresAt).toISOString() : null,
  renews: false,
  isAdmin,
  trial: { eligible: false, endsAt: null },
  subscription: null,
});

export const entitlementOf = async (
  db: MeteredDb,
  who: { subject: string; email?: string },
  isAdmin: boolean,
  now = Date.now(),
): Promise<EntitlementAnswer> => {
  if (isAdmin) return answer(true, null, true);
  const targets = await targetsOf(who);
  const row = await db.first<{ live: number; endless: number | null; lastEnd: number | null }>(
    `SELECT COUNT(*) AS live, SUM(expiresAt IS NULL) AS endless, MAX(expiresAt) AS lastEnd FROM access_grants
     WHERE target IN (${targets.map(() => '?').join(', ')}) AND pro = 1 AND ${LIVE}`,
    ...targets,
    now,
  );
  if (!row?.live) return answer(false, null, false);
  return answer(true, row.endless ? null : row.lastEnd, false);
};
