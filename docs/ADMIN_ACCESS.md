# Admin access: who gets in, who gets Pro, how it ends, what is logged

The access policy for the Cloudflare Worker at `https://gylio.app`, written for the owner and for anyone reviewing a change to it. The code is `worker/src/access.ts`, `worker/src/accessGate.ts`, `worker/src/entitlement.ts` and the admin routes in `worker/src/index.ts`; the console is `src/features/admin/AccessTab.tsx`. The tests that pin each rule are in `worker/test/access.test.ts`.

## Who is an admin
Only the sign-in subjects (Clerk user ids, `user_...`) listed in the Worker secret `ADMIN_SUBJECTS`. The list is set from the owner's Mac with `bash worker/scripts/secret.sh ADMIN_SUBJECTS` (go-live manual, section 4c) and is never stored in the database or the repository. Admin is never a grant: no request, including one from an admin, can make someone else an admin. Every admin route checks the list on every call; the app hiding or showing the console decides nothing. A signed-in person who is not an admin gets 403 from every admin route, including one who holds a Pro grant. While sign-up is closed, someone with neither an account nor a live grant is stopped earlier, with 503 `SIGNUP_CLOSED`, and never reaches the admin check. Someone with a live grant but no account yet gets their account on that first call, as the grant intends, and then the same 403. While the Worker is pausing sync to stay inside a daily allowance, every admin call, and every other `/api/*` call except the health check and `/api/me` and its subpaths, gets 503 `SYNC_PAUSED` before any of these checks.

## Who may sign in
- **Sign-up open** (the data holder is named at deploy): anyone signed in gets an account. Grants no longer decide access.
- **Sign-up closed** (today): an admin, or a person with a live grant, gets an account. Everyone else gets `503 SIGNUP_CLOSED` and nothing is stored for them. The app shows such a person their sign-in id under Settings, Sync, so they can send it to the admin.
- A grant names one sign-in id, or one email address. The address only matches when the Clerk session token carries the `email` claim (manual 4d). The Worker keeps the address's SHA-256 and a hint such as `a...@gmail.com`, never the address.
- While sign-up is closed, an account made through a grant works only while a grant for that person is live. A revoked or expired grant ends access within a minute (each Worker instance caches a grant's state for 60 seconds). The person's data stays, and a new grant lets them back into the same account.

## Who has Pro
The Worker takes no payments, so there are two ways only:
- **Admins** have Pro with no end.
- **A live grant with Pro ticked** gives the person it names Pro until it ends. With several such grants, Pro runs to the last end, or has no end if any of them has none. A grant without Pro lets the person in on the free tier, which is how to test what a free user sees.

Pro is read fresh on each `GET /api/me/entitlement`, so a revoke ends Pro on the next ask. The app asks when it opens and, on focus, at most every ten minutes. It keeps the last answer on the device until the moment it would have expired, so a revoke can take until the next app open, or ten minutes of an open tab, to show. When the person's last grant has ended, the Worker answers that ask with 403 `ACCESS_ENDED` (or 503 `SIGNUP_CLOSED`) instead of an entitlement; the app takes either as the final word and drops the Pro it saved, while any other failure, such as being offline, keeps the saved answer.

## How access ends
- **Revoke**: the admin writes a reason and presses Remove access. The reason is required and kept on the grant with who removed it and when. Revoking twice is refused (409), and an unknown grant answers 404; neither writes an audit row.
- **Expiry**: a grant made for 7, 30, 90 or 365 days ends by itself. No end date is allowed, for family and long-term testers.
- **Sign-up opening** makes grants irrelevant for sign-in. Pro from a grant still follows the grant.

## What is logged
Every grant and every revoke writes one row to `admin_audit` in the same database batch as the change, so the row exists exactly when the change happened: who did it (admin sign-in subject), when, the grant id, the role, whether it was by email or id, its end, whether it gives Pro, and for a revoke the reason. No address is ever written, in the grant or the audit row. A repeated request (below) writes no second row.

## Double clicks and retries
Each grant the console means to make carries a `requestId`. The same admin sending the same request again gets the grant it already made (200, `deduplicated: true`), so a double click or a retry after a dropped connection makes one grant. Reusing a key for a different request (another person, role, length, note or Pro choice) is refused with 409 `IDEMPOTENCY_MISMATCH`. Keys are per admin. Changing any field in the form, or a grant going through, starts a new key.

## What came from PyArcana, and what differs
Reused, from PyArcana's `workers/billing/src/roles.mjs`, `grants.mjs`, `entitlement.mjs` and their tests:
- sign-in access by role while sign-up is closed, matched by subject or by verified email;
- admin as a deploy-time list, never a grant;
- grants that give premium time, revoked with a required reason, ended by expiry;
- the idempotency key, unique per admin and request, with replay and mismatch answers;
- the audit row written in the same batch as the grant;
- tests for who gets in, who does not, revoke, expiry, the audit trail and replays.

Different, on purpose:
- **One table, not two.** PyArcana keeps sign-in roles and premium grants apart. Here a grant is sign-in access, with Pro as a tick box, because the Worker has no payments to stack against and one list is easier to read.
- **Dates are fixed when the grant is made.** PyArcana starts a grant's clock at the person's first sign-in and defers it behind paid time (`access.mjs`, `grantSchedule`). With no payments here, a 30-day grant ends 30 days after the admin makes it, whether or not the person has signed in yet. To give someone a full month from their first visit, grant it after they sign in, by their sign-in id.
- **No account is created ahead of time.** PyArcana creates an unverified account for an unknown email. Here the account appears only when the person signs in.
- **Pro is not the legacy server's gift.** The old Express server's `/api/admin/gifts` is not deployed and is untouched. On gylio.app the console's Pro tick box is the way to give Pro.

## Before it works on gylio.app
1. The change has to be merged and redeployed (`worker/REDEPLOY.md`). The redeploy applies `worker/migrations/0006_grant_pro.sql` (two columns and an index on `access_grants`).
2. `ADMIN_SUBJECTS` has to hold the owner's Clerk user id (manual 4c).
3. To grant by email, the Clerk session token has to carry the email claim (manual 4d). Without it, grant by sign-in id.
