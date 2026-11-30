# The Gylio stack: where everything lives

> One page answering "where is the site, the database, the workers, the backend, the docs, and who deploys what".
> Written 2026-11-30 from the repository (`worker/wrangler.jsonc`, `.github/workflows/*`, `docs/PRODUCTION_DEPLOYMENT.md`).
> **Not independently verified against the live account:** the sandbox this was written in cannot resolve
> `gylio.app`, and holds no Cloudflare credential. Run the checks in "Verify it is live" from a machine that can.

## At a glance

| Thing | Where | Source in the repository | Deployed by |
|---|---|---|---|
| Site (React 18 + Vite PWA) | `https://gylio.app`, served as Cloudflare Worker static assets (`ASSETS`), deep links fall back to `index.html` | `src/`, `index.html`, `vite.config.ts` | `bash worker/scripts/redeploy.sh` on the maintainer's Mac |
| API | same origin, `https://gylio.app/api/*`, Worker `gylio-api` (Hono) | `worker/src/index.ts` and siblings | same script (one Worker serves site and API, so they roll back together) |
| Database | Cloudflare D1, binding `DB`, database `gylio` | `worker/migrations/0001…0004*.sql` (records, identity and usage, analytics, feedback) | migrations applied by `worker/scripts/setup.sh` |
| Sign-in | Clerk production instance, `https://clerk.gylio.app` | `src/features/auth`, `worker/src/auth.ts`, `docs/CLERK_SETUP.md` | Clerk dashboard (nothing to deploy) |
| Preview of `main` | GitHub Pages, `https://pillb.github.io/gylio/` (static, no sign-in, no API) | `.github/workflows/pages.yml` | automatically, only after CI is green on that exact commit |
| CI | GitHub Actions | `.github/workflows/ci.yml` | runs on every push and PR |
| Legacy Express/Mongo/SQLite API | **not deployed** | `server/` | nowhere; local development and tests only |
| Docs and ledgers | the repository, `docs/` | see "Where the docs are" | git |

There are no other hosts (no Firebase, Vercel, Supabase or Render deployments exist; those guides were removed or are
marked historical).

## Request path

```mermaid
flowchart LR
    B[Browser / installed PWA] -->|HTTPS| E[Cloudflare edge: gylio.app]
    E -->|"/ and deep links"| A[Static assets from dist/]
    E -->|"/api/*  (run_worker_first)"| W[Worker gylio-api]
    W -->|SQL, owner-scoped| D[(D1 database gylio)]
    B -->|sign-in| C[Clerk: clerk.gylio.app]
    W -->|verify JWT against issuer| C
    B -. local-first .-> L[(IndexedDB / localStorage on the device)]
    L -->|outbox: queued changes| W
```

- The browser never talks to D1 directly. Every row is keyed by the verified Clerk `sub` (never by email), and every
  query is scoped to it (`worker/src/identity.ts`, `index.ts`).
- Data is **local-first**: the app keeps working offline against the on-device database
  (`src/core/device/localDatabase.ts`, stored in `localStorage` under `gylio_sqlite`), and a sync engine
  (`src/core/sync/engine.ts`) sends queued changes (an outbox in IndexedDB) and pulls changes since a cursor.
- Free-tier guard: the Worker counts its own use and answers 429/503 with `Retry-After`; the client engine honours it
  (see `docs/sync-resilience.md`).

## The API surface (shipping Worker)

| Route | Purpose |
|---|---|
| `GET /api/v1/health` | Public. `ok`, `worker`, `database`, `auth`, `usageOk`, `signupOpen`, `origin`. |
| `GET /api/sync/pull?cursor=` | Changes since a per-person sequence number. |
| `GET/PUT/DELETE /api/:entity/:id` | One record. Writes name the `version` they saw (optimistic locking); a stale one gets a conflict with the current copy; deletes are tombstones and versioned. Per-person record cap `MAX_RECORDS_PER_USER` (5000), enforced in the same statement as the insert. |
| `GET /api/me/export`, `DELETE /api/me` | Export and erase the person's own data. |
| `POST /api/analytics/events` | Anonymous product events, capped. |
| `POST /api/feedback`, `GET /api/feedback/mine` | Bug reports and feedback. |
| `GET /api/admin/analytics`, `/api/admin/feedback`, `PATCH …/:id` | Admin console; only subjects named in the `ADMIN_SUBJECTS` secret. |

Synced entities are listed in `src/core/sync/appData.ts`: tasks, events, budgets, transactions, debts. **Not synced
through the record protocol:** routines, social plans, Connection Lab progress, rewards and focus-timer state; they live
on the device (and travel in the whole-device copy where that is enabled).

## Configuration and secrets

| Setting | Where | Value / note |
|---|---|---|
| `CLERK_ISSUER`, `CLERK_AUTHORIZED_PARTIES`, `CORS_ORIGINS`, `MAX_RECORDS_PER_USER` | `worker/wrangler.jsonc` `vars` | public values |
| D1 `database_id` | `worker/wrangler.jsonc` | committed as a `TODO_REPLACE…` placeholder; `setup.sh` writes the real id into the maintainer's **local, uncommitted** copy |
| `ADMIN_SUBJECTS` | Worker secret (`bash worker/scripts/secret.sh ADMIN_SUBJECTS`) | never in git |
| Clerk publishable key | build-time `VITE_CLERK_PUBLISHABLE_KEY` | public by design; absent means the site builds without sign-in |
| Cloudflare deploy token | typed at a hidden prompt per deploy, never stored | `docs/CLOUDFLARE_GO_LIVE_MANUAL.md` |

## Deploy, roll back, back up

1. A change reaches `main` only through a PR whose CI is green (lint, complexity ceiling, type check, i18n parity, unit
   tests in UTC, Lima and Kiritimati time zones, build, Worker tests in the Workers runtime, browser audit in
   Chromium, Firefox and WebKit).
2. The preview on GitHub Pages updates itself from `main`.
3. Production: from the maintainer's checkout, `git checkout main && bash worker/scripts/redeploy.sh`. It refuses to run
   off `main` or with uncommitted changes, installs from the lockfiles, applies migrations, builds with
   `VITE_BASE_PATH=/`, deploys, and prints the health check.
4. Roll back: Cloudflare dashboard, Workers & Pages, `gylio-api`, Deployments, previous version (site and API go back
   together). Data is not rolled back; take `bash worker/scripts/export.sh` before a migration.

**Why an agent cannot redeploy from the cloud sandbox:** the deploy needs the maintainer's one-time Cloudflare token and
Clerk key typed at a prompt, by design. An agent can prepare and verify everything up to that command; the last step is
the maintainer's.

## Verify it is live (run from a machine that can reach the site)

```bash
curl -s https://gylio.app/api/v1/health          # expect ok, worker, database, auth all true
curl -sI https://gylio.app/tasks | head -1       # deep link serves the app: 200
curl -sI https://pillb.github.io/gylio/ | head -1
```

Then sign in with a disposable account, create a task, reload, open a second browser: it should arrive (see the checklist
in `docs/PRODUCTION_DEPLOYMENT.md`).

## Where the docs are

| Need | File |
|---|---|
| Agent operating rules (binding) | `AGENTS.md` (`AGENT.md` and `CLAUDE.md` point to it) |
| Where things run, deploy checks, rollback | `docs/PRODUCTION_DEPLOYMENT.md`, this file |
| First-time Cloudflare/Clerk setup | `docs/CLOUDFLARE_GO_LIVE_MANUAL.md`, `docs/CLERK_SETUP.md` |
| Implicit state machines and diagrams | `docs/state-machines.md` |
| Sync, pause, conflicts, outbox | `docs/sync-resilience.md` |
| Issues, recurring defects, findings | `docs/wiki/INDEX.md` |
| Steps taken and retrospectives | `docs/wiki/LEDGER.md` |
| Product, research, competitors | `docs/design-document.md`, `docs/research-manual.md`, `docs/competitor-gap-research.md` |
| Audits and red teams | `docs/app-audit-2026-11-10.md`, `docs/red-team-2026-10-28.md` |

The Claude project's shared folder holds working copies of some of these plus patches and bundles from earlier rounds;
the repository is the source of truth.

## Patterns in use (and where they are not)

| Pattern | Status |
|---|---|
| **Outbox** | Client side: IndexedDB sync outbox, drained by the engine with backoff. A server-side transactional outbox is not needed: there is no second system to notify. |
| **Optimistic locking** | Worker: every record has a `version`; writes and deletes must name it (single guarded SQL statement). The legacy Express server gained the same in PR #136. |
| **Idempotency** | Record writes are keyed by id, so a retry is a no-op; legacy Express creates accept an `Idempotency-Key` (PR #136). |
| **Connection pooling** | Not applicable to the shipping path: D1 is reached through a Worker binding, not a pooled TCP connection. Pool settings exist only for the legacy Mongo server (PR #136). |
