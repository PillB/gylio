/**
 * The fields the admin screens read from the Worker, one list per answer. Kept free of imports so the Worker's
 * tests can load it. `adminContract.types.ts` makes the compiler fail when these lists and the app's types in
 * billingApi.ts disagree, and `worker/test/adminContract.test.ts` checks the Worker's real answers against them.
 */
export const ACCESS_GRANT_KEYS = [
  'id', 'who', 'kind', 'role', 'note', 'createdAt', 'expiresAt', 'revokedAt', 'revokeReason', 'pro', 'state', 'accounts',
] as const;

/** `routineLimit` is optional on the client (older servers lack it), so it is not required of the Worker. */
export const ANALYTICS_KEYS = [
  'days', 'truncated', 'events', 'sessions', 'signedInSessions', 'totals', 'funnel', 'experiments', 'ads', 'daily',
] as const;

export const HEALTH_KEYS = ['days', 'truncated', 'sessions', 'vitals', 'errors', 'crashFreeSessions'] as const;
