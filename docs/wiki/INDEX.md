# GYLIO Operational Wiki — Issues, Findings & Root-Cause Analyses

> Living document. Append as new findings land. Newest entries at the **top** of each section.
> Every entry needs: date, round, severity, root cause, fix, verification, status.

## How to use this wiki
- **Issue found → log it here** with root cause analysis (5 Whys / IS-IS / fault tree as needed).
- **Repeated issue across rounds → promote to [Recurring Issues](#recurring-issues) register** + add preemption note.
- **Fix verified in Chrome after code change → status: `verified-prod`**. Before that: `open`, `root-caused`, `fix-in-progress`, `fix-committed`.
- **Hypothesis fails once → research online first** before retrying (per AGENTS.md rule).

---

## Reviews
- [Layout, structure and tour review, 2026-10-06](layout-review-2026-10-06.md): ratings, layout proxy, trade-offs, experiment designs (PR #95).
- [Implicit state machines, 2026-11-11](../state-machines.md): inventory of 14 machines, diagrams, findings SM-1 … SM-9 below.

- [World-class bar review, 2026-12-01](world-class-bar-2026-12-01.md): 19-dimension scored gap table, property tests, power/SRM tooling, synthetic monitor.

## Findings Log

### TZ-1 · FIXED · Calendar days read from the UTC clock (found by simulating environment drift, 2026-11-21)
- **Severity:** P1 (streaks), P2 (recurrence, welcome-back) · **Status:** fix-committed; verified in Chromium with the browser in America/Lima and a mocked clock (fails with the old code, passes with the fix)
- **Found by:** running the unit suite with `TZ=Pacific/Kiritimati`; two tests failed, which led to a grep for the same pattern in code.
- **Impact:** `formatDateKey` (rewards) used the UTC day, so a completion at 20:30 in Lima got tomorrow's key and "tonight after yesterday" reset a 4-day streak to 1. `getWeekStart` and the recurring `addDays` turned local midnight back into UTC, so in Europe and Asia (UTC+1 and up) a daily recurring task's next date was the date it was last made, and the weekly bucket began on Sunday. The welcome-back card used the UTC day for "dismissed today" and "last seen", so a card dismissed at 18:00 in Lima reappeared at 20:00.
- **Root cause:** a calendar day is not an instant. Three parallel helpers (`toDateKey`, `formatLocalDateKey`, rewards `formatDateKey`) existed, only two were local, and nothing enforced the choice. Tests ran in the author's zone (UTC on CI), so they could not see it.
- **Fix:** `src/core/utils/dateKey.ts` (local key now, UTC arithmetic for adding days and counting days); rewards, recurrence, welcome-back, ad rotation and admin export use it; ESLint ban with a test pinning what it flags; `useZoneAndClock` test helper; CI job runs the suite in Lima and Kiritimati; two zone-dependent tests corrected (they asserted a UTC string for a local date).
- **Left as is (trade-offs in the PR):** `toDateKey` and `formatLocalDateKey` and `useClock.getLocalDateKey` still duplicate `localDateKey`; monthly recurrence keeps `setMonth` overflow (31 Jan to 3 Mar).

### SM-10 … SM-14 · FIXED+VERIFIED · Cross-screen and cross-tab state (round SM-2, 2026-11-30)
- **Severity:** P1 (SM-10, SM-12), P2 (the rest) · **Status:** fix-committed with tests that failed on the old code; verified by a live Playwright click-through of every control on all nine screens and a first-week / first-month simulation that opens every screen after each step
- **Full analysis and diagrams:** [docs/state-machines.md](../state-machines.md) (section "Round SM-2")
- **SM-10** local database: `updateTask`/`updateEvent` (and six sibling updaters) merged with `updates.x ?? current.x`, so `null`, the value for "none", restored the old value in the saved copy. Removing an event's reminder or location, or clearing a task's date or event link, looked done and came back after a reload. Root cause: nullish coalescing used as "keep if not mentioned". Fix: `definedOnly()` (null clears, undefined means not mentioned).
- **SM-11** calendar link: deleting an event left its task pointing at it (SM-10 made that permanent), and the task then vanished from "schedule a task" and suggestions for good. Fix: a pure `planLinkRepairs` mends the two provable cases when the calendar opens (dangling link cleared; missing back-link restored). The reciprocal pair is still two writes, not one atomic write; this repairs it rather than preventing it.
- **SM-12** routines and social plans: a tab left open overnight wrote its stale completion log / step list over what another tab had saved, and never showed the other tab's change. Fix: read the saved row before writing, and follow other tabs' saves (`useOnDataChanged`), as tasks, calendar and budget already did.
- **SM-13** social reminders: deleting a plan, or removing its reminder, left the scheduled reminder to fire. Fix: cancel on delete and when the plan no longer has a future reminder.
- **SM-14** copy: "Task completion streak: 1 days", "All 1 tasks done today", "1 steps", "Best: 1 days", "(1 items)". Fix: `_one`/`_other` forms in en and es-PE, and `src/i18n/plurals.test.ts` fails on any counted English message without a singular.
- **Open (found, not fixed, disclosed in the PR):** yesterday's unfinished task is not on **Today**; it is in Upcoming ("Overdue") and Backlog only, and Today says "Nothing scheduled for today". Evidence-based practice for a low-shame rollover is a calm "1 earlier task is still open: move to today / leave it" row on Today; it needs copy, analytics and a decision on the non-punitive wording, so it is left for a product decision.
- **Open:** a plain `<a href>` to Terms/Privacy reloads the whole app; Playwright 1.65's WebKit reports the Spanish catalogue request twice (modulepreload plus import) in Dependabot PR #139 and WebKit cannot be installed in the cloud sandbox, so that PR is left open.

### SM-1 … SM-9 · FIXED+VERIFIED · Implicit state machines (round SM-1, 2026-11-11)
- **Severity:** P1 (SM-2, SM-3, SM-9 focus streak), P2 (the rest) · **Status:** fix-committed, verified in Chrome (Playwright, fake clock)
- **Full analysis and diagrams:** [docs/state-machines.md](../state-machines.md)
- **SM-1** sync engine: a network blip erased a server-requested pause (client broke `Retry-After`) and hid `closed` / `other-account`. Root cause: the shown state doubled as the pause record.
- **SM-2** focus timer: countdown by tick count; Chrome's hidden-tab throttling stretched a 25-minute block. Root cause: time derived from ticks, not a deadline.
- **SM-3** focus timer: finished stretches in a single slot saved only by the Tasks screen; overwritten, dropped on a failed save, lost on reload.
- **SM-4** focus timer: a skipped block counted as a finished session; resume moved the start; switching from a paused block lost the time; unclamped settings.
- **SM-5** account save: "Save now" and the first upload bypassed the save lock; two PUTs from one version made a false conflict.
- **SM-6** account save: 409 with no account copy gave status `conflict` with nothing to show, retried every 15 s for ever.
- **SM-7** account save: answers arriving after sign-out still changed status, opened the banner or restored data.
- **SM-8** tracker + focus timer: only one direction stopped the other; overlap counted twice in worked time.
- **SM-9** task rewards: complete/reopen loops paid every time; the focus streak was unreachable (only a dead `startPomodoro` wrote it); Daily Mode flipped a stale cached status.

### R0-5 · FIXED+VERIFIED · XP/streaks never persisted on web (silent data loss in SQLite shim)
- **Date:** 2026-09-30 · **Round:** 0 · **Severity:** P0 · **Status:** fix-committed, verified in Chrome
- **Symptom:** Completing a task (3/3 micro-steps done, checkbox marked complete) left Rewards at **0 XP, streak 0** — the product's core positive-reinforcement loop was dead on the web platform. No console error or warning.
- **Root cause (5 Whys):**
  1. Why no XP? `rewards_progress` row never updated (verified via localStorage inspection: points 0, streak 0, lastTaskCompletionDate null).
  2. Why no update? `UPDATE rewards_progress SET … WHERE id = 1` (useDB.ts:512) — WHERE used a **literal** instead of `?`.
  3. Why does that matter? The web SQLite shim (`src/shims/expo-sqlite.ts`) UPDATE parser only matched `WHERE col = ?`; literal-WHERE statements failed the regex.
  4. Why silent? The shim's fallthrough is `_emptyResult()` — reports **success with rowsAffected 0** for any unrecognized statement. No error, no warn.
  5. Why did no test catch it? No test existed for the shim's UPDATE/DELETE WHERE forms; every other statement in useDB.ts uses parameterized `WHERE id = ?` (tasks/events/budgets/debts/social/routines all persisted fine — only rewards_progress was affected).
- **Fix (3 parts):**
  1. `useDB.ts` — parameterized the WHERE (`WHERE id = ?` + arg `1`), consistent with every other statement.
  2. `expo-sqlite.ts` — UPDATE and DELETE parsers now accept numeric-literal WHERE values.
  3. `expo-sqlite.ts` — unrecognized statements now `console.warn` (silent data loss made impossible to miss; runtime still resolves success to avoid behavior change).
- **Test-first:** `src/shims/expo-sqlite.test.ts` — 5 tests incl. literal-WHERE UPDATE/DELETE (red→green), parameterized regression guard, zero-match rowsAffected=0, warn-on-unknown.
- **Verification:** lint ✓ typecheck ✓ 205/205 client ✓ i18n ✓; live Chrome: task completed → **10 XP / 100 XP, streak 1 day, lastTaskCompletionDate=today**.
- **Trade-off disclosed:** Unknown-statement handling resolves success (with warn) rather than rejecting — a hard reject is safer but risks breaking flows that currently depend on no-op statements (e.g. PRAGMA/ALTER are intentional no-ops). Revisit with a full statement audit if another silent-loss class appears.

### R0-6 · FIXED+VERIFIED · Gamification copy violated the project's own evidence policy
- **Date:** 2026-09-30 · **Round:** 0 · **Severity:** P2 · **Status:** fix-committed, verified in Chrome
- **Finding:** `rewards.gamificationHelper` used "dopamine engagement" framing — listed under **Claims to avoid** in `docs/research-manual.md` §3. `rewards.skipTokensHelper` cited "research shows — triggers full abandonment for 1 in 3 users" — unsourced precise stat, violating §11 research-backed copy policy.
- **Fix:** Rewrote both strings in en.json + es-PE.json with neutral, autonomy-framed copy (SDT-aligned). Verified live in Chrome: both old strings gone, parity gate green.
- **Follow-up logged:** Task-template "why" copy (e.g. "Huberman: 20–30 minutes of cardio raises BDNF, dopamine…") makes physiological claims with personality-attribution instead of citations — needs the full §11 checklist or neutral rewrite (see backlog WI-006).

### R0-1 · RESOLVED — analytics pipeline was never a stub (wrong finding, corrected)
- **Date:** 2026-09-30 · **Round:** 1 correction · **Severity:** — · **Status:** resolved-as-wrong
- **Original claim:** `src/core/analytics/index.ts:99` TODO meant no data left the app.
- **What was actually true:** The TODO was stale. `src/core/analytics/upload.ts` drains the queue to `POST /api/analytics/events` every 20s + on page hide when `VITE_BILLING_ENABLED=true`; the server validates (`server/analytics/validateEvents.js`) and persists to `analytics_events` (SQLite/Mongo). Verified live: 670 events on the server including `task_completed`, `ad_impression`, `experiment_exposure`, with dedup via the `eventId` unique index.
- **Lesson (meta-finding):** A TODO comment described an aspiration (third-party provider) and read like a missing implementation. Comments that describe "what is missing" must name the actual mechanism or be removed — stale TODOs cost a full investigation here.
- **Remaining data-quality caveat:** React StrictMode double-fired ad impression effects in dev, inflating `ad_impression` counts (fixed in R1-1 below); historical rows are inflated — treat pre-fix dev CTR as unreliable.

### R1-1 · Ads: non-intrusive monetization package (user request)
- **Date:** 2026-09-30 · **Round:** 1 · **Severity:** feature · **Status:** fix-committed, verified in Chrome
- **What was added:** `rewards` placement (content-rich pause point, outside all work flows); per-session frequency cap (3 per placement, `sessionStorage`); StrictMode-safe impression counting; AdSense CLS guard (100px reserve); phantom-impression fix; `docs/billing/ADS.md` policy doc (was referenced, never written).
- **Bug caught live:** capped mounts were still counting + tracking impressions for ads never rendered (measurement integrity). Test-first regression: red→green verified by temporarily reverting the fix.
- **Trade-off disclosed:** "Lucrative" honesty — display RPMs ($1–5) are a trickle at this scale; the real revenue lever is house cards driving Pro conversion, which this package strengthens (better viewability, clean CTR, no CLS). Aggressive monetization (interstitials, more placements, autoplay) was explicitly rejected: it would break the accessibility contract and the trust of the exact audience the product serves (per research-manual §8 and ADS.md policy).

### R0-2 · Premium flows are untestable locally
- **Date:** 2026-09-30 · **Round:** 0 · **Severity:** P1 · **Status:** open (accepted risk)
- **Finding:** Billing gates and A/B paywall UI cannot be fully exercised locally (Paddle/MercadoPago need live credentials). `VITE_BILLING_ENABLED=false` is the correct fail-closed posture; keep dev entitlement helpers for local E2E. Per AGENTS.md blocked-resource rule: surface, don't retry.

### R0-7 · Onboarding UX: reassurance copy repeats 4× per step
- **Date:** 2026-09-30 · **Round:** 0 · **Severity:** P3 · **Status:** open
- **Finding:** Every onboarding step repeats 3–4 near-identical paragraphs ("Set up only what helps you…", "Saved on this device. You can leave now…", "Neutral defaults are already selected…", "Choose what feels comfortable…"). Violates the "short content blocks" principle; adds reading load for the exact users who struggle with text volume.
- **Also:** Step 3 says "Nothing on this screen is a consent or eligibility requirement" — defensive-legalese-flavored copy with no user value; consider cutting.
- **Minor:** A single Today task renders inside a "Chunk 1" header — grouping noise with one item.

### R0-4 · Competitor positioning context
- **Date:** 2026-09-30 · **Round:** 0 · **Severity:** P2 · **Status:** open
- **Finding:** Comparison set: Goblin.tools (free web breakdown), Tiimo ($54/yr), Structured, Focusmate ($6.99–9.99/mo), Todoist ($60/yr after Dec 2025 hike), TickTick ($35.99/yr), Habitica ($4.99/mo), YNAB ($109/yr). GYLIO uniquely combines tasks+calendar+budget+social+routines+gamification accessibility-first. Per-feature completeness of the *combined* domains is the prod bar. Sweep deferred until QA baseline green.

---

## Recurring Issues (Preemption Register)

| Issue pattern | First seen | Recurred in | Preemption note |
|---|---|---|---|
| A calendar day taken from the UTC clock (`toISOString().slice(0, 10)`) or a local-midnight Date turned back into UTC | routines helper fix (earlier), e2e Flow A evening failure | TZ-1 (streaks, recurrence, welcome-back); CI-001/002 were the same family (time of day) | Use `localDateKey` / key arithmetic in `src/core/utils/dateKey.ts`. Guards: ESLint ban (`src/test/utcDayKeyBan.test.ts`), `useZoneAndClock` tests, CI `time-zones` job (Lima, Kiritimati). |
| A displayed state used as the record of *why* (SM-1) | SM-1 | — | Keep the cause (pause reason, deadline, owner) in its own field; the shown state is derived from it, never read back as a fact. |
| Side effects and time inside state updaters / tick counting (SM-2, SM-3) | SM-2 | — | Timers keep a wall-clock deadline; reducers stay pure (StrictMode runs them twice); a queue, not a slot, for anything that must not be lost. |
| Two paths to one server write without a shared lock, and async answers after the user changed (SM-5, SM-7) | SM-5 | — | Every write path takes the same lock; every `await` that ends in state or storage checks it is still for the same person. |
| An award on an edge that can be crossed back and forth (SM-9) | SM-9 | — | Pay once per item (ledger) or reverse on the way back; grep for every writer of a displayed counter before shipping it. |
| `x ?? current.x` (or `||`) used to merge an update, which turns `null` into "keep the old value" (SM-10) | SM-10 | — | Merge with `definedOnly(updates)`; `useDB.clearFields.test.tsx` reads the row back after clearing every nullable field. Grep for `?? current.` when adding an updater. |
| A read-modify-write from the screen's copy of a row, in an app that can be open in two tabs (SM-12) | SM-5 (account save), SM-12 (routines, social) | — | Read the saved row inside the write, and subscribe the screen with `useOnDataChanged`. `useRoutines.crossTab.test.tsx` shows the shape. |
| A counted English message with no singular (SM-14) | SM-14 | — | `src/i18n/plurals.test.ts` fails the build; give the key `_one` and `_other` and pass `count`. |
| Silent success on unsupported SQL in compat layers | R0-5 (shim) | — | Any new shim/parser code must warn-or-throw on unrecognized input; complexity gate now covers src/shims. Grep `_emptyResult()` when extending the SQL subset. |
| Stale hard-coded product constants in copy (trial length) | R0-6 (10-day vs 7) | — | When a billing constant changes, grep i18n for the old number; consider interpolating `trialDays` from the catalog into copy (backlog follow-up). |
| Unsourced "research shows" claims in user copy | R0-6 | — | Every research-flavored claim must pass research-manual §11 (exact source, population match, no mechanism claims); template copy audit pending (WI-006). |
| A setting or promise is saved and shown, but nothing acts on it (calendar reminders were never shown; skip-token text described a choice that did not exist) | RT-2026-12-24 | first round | For each saved setting, test the effect, not the save: a test that advances the clock or runs the consumer and sees the outcome. |

---

## A/B Experiments Register

| Expt ID | Hypothesis | Primary metric | Control | Treatment | Result | Round | Status |
|---|---|---|---|---|---|---|---|
| (empty) | — | — | — | — | — | — | (populate when experiments are designed) |

---

## Retrospective — Round 0 (2026-09-30)

| Question | Answer |
|---|---|
| What worked? | Doc absorption before infra setup; governance files created before testing so every subsequent step is tracked. |
| What didn't? | Nothing failed yet (setup round). |
| What to change next round? | Establish test baseline first; Chrome-test every navigation turn; root-cause before fixing. |
| Preemptions to add | Treat test failures as regression signals, never as flake to be skipped, unless statistically proven flaky. |
