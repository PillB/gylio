-- Access while sign-up is closed, after PyArcana's admin roles (workers/billing/src/roles.mjs).
-- An admin grants access to an email address or a sign-in subject; that person may then create an account even though
-- sign-up is closed. Admin itself is never stored: it stays the ADMIN_SUBJECTS list set at deploy.
--   target:      'email:' + SHA-256 of the trimmed, lower-cased address, or 'subject:' + the sign-in subject.
--                The address itself is never stored; emailHint ("a...@gmail.com") is what the console shows.
--   expiresAt:   NULL means no end. A revoked or expired grant no longer lets anyone in.
CREATE TABLE IF NOT EXISTS access_grants (
  id TEXT PRIMARY KEY,
  target TEXT NOT NULL,
  emailHint TEXT,
  role TEXT NOT NULL,
  note TEXT,
  createdAt INTEGER NOT NULL,
  createdBy TEXT NOT NULL,
  expiresAt INTEGER,
  revokedAt INTEGER,
  revokedBy TEXT,
  revokeReason TEXT
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_access_target ON access_grants (target);

-- The grant an account was created with, so that while sign-up is closed, revoking or ending the grant ends access.
-- NULL for accounts made while sign-up was open, and for admins.
ALTER TABLE identities ADD COLUMN grantId TEXT;

-- Every admin change to access, written in the same batch as the change.
CREATE TABLE IF NOT EXISTS admin_audit (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_admin_audit_at ON admin_audit (at);
