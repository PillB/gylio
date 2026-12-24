-- Accounts just erased. A session token stays valid for about a minute after the sign-in is removed, so another
-- device could otherwise bring the account back. subjectHash is a SHA-256, never the sign-in id itself.
-- The daily cron removes each row, with anything written under userId in the meantime (src/deleted.ts).
CREATE TABLE IF NOT EXISTS deleted_accounts (
  subjectHash TEXT PRIMARY KEY,
  userId TEXT NOT NULL,
  deletedAt INTEGER NOT NULL
);
