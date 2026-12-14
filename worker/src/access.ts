/**
 * Who may create an account while sign-up is closed, after PyArcana's admin roles (workers/billing/src/roles.mjs and
 * tests/tester-onboarding.test.mjs).
 *
 *   GET  /api/admin/access             ?state=active|expired|revoked|all (default active)
 *   POST /api/admin/access             {email | subject, role: tester|invited, days: 1..3650 | null, note?, pro?, requestId?}
 *   POST /api/admin/access/:id/revoke  {reason}
 *
 * A grant names one email address or one sign-in subject (Clerk's user id). The address is matched only at the first
 * sign-in, against the `email` claim of the session token, and is never stored: the grant keeps its SHA-256 and a hint
 * ("a...@gmail.com"). No Gmail canonicalisation: "a.b@gmail.com" and "ab@gmail.com" are different grants, as in
 * PyArcana. Admin is never a grant; it stays the ADMIN_SUBJECTS list set at deploy.
 *
 * While sign-up is closed, an account made through a grant works only while that grant is live: revoking it, or
 * letting it expire, ends that person's access (their data stays, and a new grant lets them back in). Once sign-up
 * opens, every account works and grants no longer matter.
 *
 * `pro: true` also gives Pro while the grant is live, after PyArcana's gift and tester grants (grants.mjs); see
 * entitlement.ts. `requestId` is PyArcana's idempotency key: the same admin sending the same request twice makes one
 * grant (200, deduplicated), and reusing a key for a different request is refused (409).
 */

export const ROLES = ['tester', 'invited'] as const;
export type Role = (typeof ROLES)[number];
export const STATES = ['active', 'expired', 'revoked', 'all'] as const;
export type GrantState = Exclude<(typeof STATES)[number], 'all'>;
export const MAX_DAYS = 3650;
const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const SUBJECT = /^[A-Za-z0-9_-]{3,64}$/;
const REQUEST_ID = /^[A-Za-z0-9_-]{8,100}$/;

export type GrantRow = {
  id: string;
  target: string;
  emailHint: string | null;
  role: string;
  note: string | null;
  createdAt: number;
  createdBy: string;
  expiresAt: number | null;
  revokedAt: number | null;
  revokedBy: string | null;
  revokeReason: string | null;
  pro: number;
  requestId: string | null;
};

export type NewGrant = {
  target: string;
  emailHint: string | null;
  role: Role;
  note: string | null;
  expiresAt: number | null;
  pro: boolean;
  requestId: string | null;
};
type Checked<T> = { value: T } | { error: string };

export const normalizeEmail = (raw: string): string => raw.trim().toLowerCase();

export const sha256Hex = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

export const emailTarget = async (email: string): Promise<string> => `email:${await sha256Hex(normalizeEmail(email))}`;
export const subjectTarget = (subject: string): string => `subject:${subject}`;

/** "ana.perez@gmail.com" becomes "a...@gmail.com": enough to recognise, not enough to write to. */
export const emailHint = (email: string): string => {
  const [local, domain] = normalizeEmail(email).split('@');
  return `${local.slice(0, 1)}...@${domain}`;
};

const daysToExpiry = (days: unknown, now: number): Checked<number | null> => {
  if (days === null) return { value: null };
  if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > MAX_DAYS) return { error: `days must be a whole number from 1 to ${MAX_DAYS}, or null for no end` };
  return { value: now + days * DAY_MS };
};

const shortText = (value: unknown, max: number): Checked<string | null> => {
  if (value === undefined || value === null || value === '') return { value: null };
  if (typeof value !== 'string' || value.length > max) return { error: `must be text of at most ${max} characters` };
  return { value: value.trim() || null };
};

const proOf = (value: unknown): Checked<boolean> =>
  value === undefined || typeof value === 'boolean' ? { value: value === true } : { error: 'pro must be true or false' };

const requestIdOf = (value: unknown): Checked<string | null> => {
  if (value === undefined || value === null) return { value: null };
  return typeof value === 'string' && REQUEST_ID.test(value) ? { value } : { error: 'requestId must be 8 to 100 letters, digits, - or _' };
};

/** The targets that name this person: their sign-in subject, and the email in their session token when it carries one. */
export const targetsOf = async (who: { subject: string; email?: string }): Promise<string[]> => [
  subjectTarget(who.subject),
  ...(who.email ? [await emailTarget(who.email)] : []),
];

const targetOf = async (body: Record<string, unknown>): Promise<Checked<{ target: string; emailHint: string | null }>> => {
  const { email, subject } = body;
  if ((email === undefined) === (subject === undefined)) return { error: 'give exactly one of email or subject' };
  if (typeof email === 'string' && EMAIL.test(normalizeEmail(email))) return { value: { target: await emailTarget(email), emailHint: emailHint(email) } };
  if (typeof subject === 'string' && SUBJECT.test(subject.trim())) return { value: { target: subjectTarget(subject.trim()), emailHint: null } };
  return { error: email !== undefined ? 'email is not a valid address' : 'subject must be a sign-in id such as user_2abc' };
};

/** Checks an admin's grant request. Every field is checked; the first problem is the answer. */
export const validateGrant = async (body: Record<string, unknown>, now: number): Promise<Checked<NewGrant>> => {
  const target = await targetOf(body);
  if ('error' in target) return target;
  if (!(ROLES as readonly unknown[]).includes(body.role)) return { error: `role must be one of ${ROLES.join(', ')}` };
  const expiresAt = daysToExpiry(body.days, now);
  if ('error' in expiresAt) return expiresAt;
  const note = shortText(body.note, 200);
  if ('error' in note) return { error: `note ${note.error}` };
  const pro = proOf(body.pro);
  if ('error' in pro) return pro;
  const requestId = requestIdOf(body.requestId);
  if ('error' in requestId) return requestId;
  return { value: { ...target.value, role: body.role as Role, note: note.value, expiresAt: expiresAt.value, pro: pro.value, requestId: requestId.value } };
};

export const validateRevoke = (body: Record<string, unknown>): Checked<string> => {
  const reason = shortText(body.reason, 200);
  if ('error' in reason || reason.value === null) return { error: 'reason is required, at most 200 characters' };
  return { value: reason.value };
};

export const grantState = (row: Pick<GrantRow, 'revokedAt' | 'expiresAt'>, now: number): GrantState => {
  if (row.revokedAt !== null) return 'revoked';
  if (row.expiresAt !== null && row.expiresAt <= now) return 'expired';
  return 'active';
};

/** What the console shows. A subject is shown whole (it is an id the admin pasted); an address only as its hint. */
export const grantView = (row: GrantRow, now: number, accounts = 0) => ({
  id: row.id,
  who: row.target.startsWith('subject:') ? row.target.slice('subject:'.length) : row.emailHint,
  kind: row.target.startsWith('subject:') ? ('subject' as const) : ('email' as const),
  role: row.role,
  note: row.note,
  createdAt: row.createdAt,
  expiresAt: row.expiresAt,
  revokedAt: row.revokedAt,
  revokeReason: row.revokeReason,
  pro: row.pro === 1,
  state: grantState(row, now),
  accounts,
});

/**
 * Whether a stored grant is the one this request asked for, so a replayed requestId can be answered with it. The
 * expiry is compared as a length (days), because the replay arrives later than the first send.
 */
export const sameRequest = (row: GrantRow, grant: NewGrant, now: number): boolean =>
  row.target === grant.target &&
  row.role === grant.role &&
  (row.note ?? null) === grant.note &&
  (row.pro === 1) === grant.pro &&
  lengthOf(row.expiresAt, row.createdAt) === lengthOf(grant.expiresAt, now);

const lengthOf = (expiresAt: number | null, from: number): number | null => (expiresAt === null ? null : expiresAt - from);

/** SQL condition and parameters for a live grant (neither revoked nor expired). */
export const LIVE = 'revokedAt IS NULL AND (expiresAt IS NULL OR expiresAt > ?)';
