# Threat model

What could go wrong for the people who use Gylio and for the company, how the code stops it, which test proves that,
and what is left. STRIDE (spoofing, tampering, repudiation, information disclosure, denial of service, elevation of
privilege), applied to the one shipping system: the static app and the Cloudflare Worker at `https://gylio.app`, with
D1 for data and Clerk for sign-in. The legacy `server/` is not deployed and is out of scope.

Written 2026-12-12 from the code on main. `src/build/threatModel.test.ts` fails when the Worker registers a route that
is not in the table below, or when a guard named here no longer exists, so this page cannot quietly fall behind.

## Assets
- **A person's records** (tasks, calendar, budget, routines): private, owner only.
- **Account and access grants**: who may sign in while sign-up is closed.
- **Analytics events**: no identity by design; their worth is that they are honest (A/B decisions rest on them).
- **Feedback reports**: free text a person chose to send; may hold personal detail.
- **The daily free allowance** (100,000 Worker requests, D1 reads and writes, log volume): when it is spent, sync pauses for everyone.

## Entry points

| Route | Who may call it | Owner check |
|---|---|---|
| `/api/v1/health` | anyone | none needed: booleans only |
| `/api/analytics/events` | the app's own origin | none: events carry no identity |
| `/api/feedback` | signed in | report stored with the caller's account |
| `/api/feedback/mine` | signed in | `userId = ?` |
| `/api/me/admin` | signed in | answers for the caller only |
| `/api/me/entitlement` | signed in | uses the caller's verified subject or session email and only their own active Pro grants |
| `/api/admin/access` | admins (`ADMIN_SUBJECTS`) | admin gate |
| `/api/admin/access/:id/revoke` | admins | admin gate |
| `/api/admin/analytics` | admins | admin gate |
| `/api/admin/health` | admins | admin gate |
| `/api/admin/feedback` | admins | admin gate |
| `/api/admin/feedback/:id` | admins | admin gate |
| `/api/sync/pull` | signed in | `userId = ?` |
| `/api/me/export` | signed in | `userId = ?` |
| `/api/me` | signed in | deletes the caller's rows only |
| `/api/:entity/:id` | signed in | `userId = ?` on every statement |

## Threats, mitigations and guards

| # | STRIDE | Threat | Mitigation in code | Guard |
|---|---|---|---|---|
| T1 | Spoofing | A forged or expired session token reads someone's data | RS256 verification against Clerk's keys, issuer and authorized parties checked; the owner id comes only from the verified `sub` | `worker/test/api.test.ts` |
| T2 | Elevation | A signed-in person reaches another person's rows by changing an id | Every statement on `records` filters by the owner set once by the sign-in middleware | `worker/test/node/separation.test.ts`, `worker/test/separation.test.ts` |
| T3 | Elevation | A tester or invited account reaches the admin console | Admin is the deploy-time `ADMIN_SUBJECTS` list, never a grant; one gate in front of `/api/admin/*` | `worker/test/access.test.ts` |
| T4 | Elevation | Sign-up while the data holder is not yet named | Closed sign-up gate: existing accounts, admins and live grants only | `worker/test/access.test.ts` |
| T5 | Tampering | Forged analytics skew an A/B decision | Origin check, schema with capped strings and no free text, duplicate event ids ignored; the admin readout (PR #170) refuses to read a test whose split is off | `worker/test/analytics.properties.test.ts` |
| T6 | Information disclosure | Personal data in analytics or error reports | Events have no account id or free text; client errors report class and file only, and a message with an email address is dropped before it leaves | `worker/test/analytics.test.ts`, `src/core/analytics/health.test.ts` |
| T7 | Information disclosure | Script injected through feedback text runs in the admin console | React renders text, never HTML; the legal pages build elements without `innerHTML`; the API's CSP lets nothing load or run | `src/core/csp.test.ts` |
| T8 | Information disclosure | Logs keep personal data | No log line per request; errors only, with no request bodies | `worker/test/node/config.test.ts` |
| T9 | Denial of service | Anyone spends the free daily allowance, which pauses sync for everyone | Usage meter sheds sync at 90% and analytics at 50% with Retry-After; clients back off; export and erasure stay open | `worker/test/d1Limits.test.ts`, `src/core/analytics/upload.test.ts` |
| T10 | Repudiation | An admin grants or revokes access and nobody can tell who | Grants store who created and who revoked them, when, and why | `worker/test/access.test.ts` |
| T11 | Tampering | A dependency with a known high or critical advisory ships | CI fails on such an advisory in any graph that ships | `src/build/auditBudget.test.ts` |
| T12 | Elevation | A caller receives Pro through someone else's, expired, or revoked grant | Entitlement looks up only live Pro grants for the authenticated caller, with separate admin handling | `worker/test/access.test.ts` |

## What is left, and whose it is

1. **T9 is open to a script that sends a fake Origin.** The Origin check stops browsers on other sites, not a script, and Cloudflare counts a request before the Worker can refuse it. The fix is a rate-limiting rule for `/api/*` in the Cloudflare dashboard (the free plan includes one). Owner's step: it is an account setting.
2. **An admin's Clerk account is the key to the console.** Two-factor sign-in on every account listed in `ADMIN_SUBJECTS` is the mitigation. Owner's step, in Clerk.
3. **T5 can be pushed by a patient script.** The split check catches gross skew, not a balanced flood. Accepted while tests run on small traffic; a per-device signature would close it and is a privacy decision.
4. **No penetration test by an outside party.** The red-team passes (`docs/red-team-2026-10-28.md` and the December rounds in `docs/wiki/LEDGER.md`) were done by the same team that wrote the code.
