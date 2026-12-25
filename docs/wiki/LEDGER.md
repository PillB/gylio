# GYLIO Operations Ledger — Steps Taken & To Take

> Companion to `docs/wiki/INDEX.md`. Wiki = findings & analysis. Ledger = actions & sequencing.
> Append entries; never delete history. Mark status as work progresses.

## Standing entry format

```
### <STEP-ID> · <date> · <round>
- **Action:** what was done / will be done
- **Artifacts:** files touched / created
- **Verification:** what gates it (tests, Chrome pass, lint)
- **Status:** done | in-progress | blocked | queued
- **Wiki ref:** WI-xxx if a finding was raised
```

---

## Round 0 — Project absorption & governance setup (2026-09-30)

### STEP-001 · 2026-09-30 · Round 0
- **Action:** Absorbed all project documentation: README, AGENTS.md, CLAUDE.md, docs/design-document.md, docs/research-manual.md, docs/pricing-strategy-final.md (partial), docs/production-readiness-solarize-v6.md, docs/Research_changes.md (partial), docs/ci-localization-root-cause-2026-08-23.md, docs/solarize-academy-ledger.jsonl (format reference), Claude_changes.md (partial), social-snapshot.md.
- **Artifacts:** none (read-only)
- **Verification:** n/a
- **Status:** done

### STEP-002 · 2026-09-30 · Round 0
- **Action:** Audited git state: branch `claude/project-thread-pjd5t4` @ `fe8d968`, 33 commits ahead of `main@6cca09d`, clean tree, no stashes, 7 open PRs (2 feature drafts, 5 dependabot). Synced with `git fetch origin`.
- **Artifacts:** none (read-only)
- **Verification:** `git status`, `git log --oneline --graph --all -30`
- **Status:** done

### STEP-003 · 2026-09-30 · Round 0
- **Action:** Created governance infrastructure: `docs/wiki/INDEX.md` (issues & findings) and `docs/wiki/LEDGER.md` (this file). Wired AGENTS.md governance rules (expert-standard decision rule, trade-off disclosure, test-per-task, complexity ceiling, Chrome browsing verification, blocked-service surfacing).
- **Artifacts:** docs/wiki/INDEX.md, docs/wiki/LEDGER.md, AGENTS.md, CLAUDE.md
- **Verification:** human review
- **Status:** done

### STEP-004 · 2026-09-30 · Round 0
- **Action:** Ran full quality gate baseline: lint ✓, typecheck ✓, check:i18n ✓, test 200/200 ✓, build ✓ (main bundle 1.11 MB / 329 KB gzip — no route-level code splitting, known debt), test:server 186/186 ✓.
- **Artifacts:** none (read-only)
- **Verification:** all gates green
- **Status:** done

### STEP-005 · 2026-09-30 · Round 0
- **Action:** Chrome walkthrough started (no-auth dev build, port 5174 — trade-off: avoids burning Clerk dev-instance OTP limits; auth flow gets a separate pass). Onboarding 3-step flow walked end-to-end; task creation with micro-steps; completion loop; Rewards tab.
- **Artifacts:** none
- **Verification:** every turn in Chrome; findings → wiki R0-1/R0-5/R0-6/R0-7
- **Status:** in-progress

### STEP-006 · 2026-09-30 · Round 0
- **Action:** **Root-caused and fixed the XP/streak persistence bug (P0)** — silent data loss in web SQLite shim (literal WHERE unsupported, silently ignored). Test-first: 5 new shim tests (red→green). Also fixed two evidence-policy copy violations in rewards strings (en+es-PE). All gates re-run green (205/205).
- **Artifacts:** src/shims/expo-sqlite.ts, src/shims/expo-sqlite.test.ts (new), src/core/hooks/useDB.ts, src/i18n/en.json, src/i18n/es-PE.json
- **Verification:** lint ✓ typecheck ✓ 205/205 ✓ i18n ✓ + live Chrome re-test (10 XP, streak 1)
- **Status:** done

---

### STEP-007 · 2026-09-30 · Round 0
- **Action:** Continued Chrome walkthrough: Calendar (event create with validation, task linking), Budget (render + weekly review + health check), Social/Routines (premium gates correct, trial CTA → pricing), Pricing (PEN locale pricing, fail-closed account CTA), Settings (a11y controls). Found and fixed trial-length copy inconsistency (gate said 10 days, canonical TRIAL_DAYS=7).
- **Artifacts:** src/i18n/{en,es-PE,fr}.json
- **Verification:** i18n parity ✓, 205/205 ✓, live Chrome ✓
- **Status:** done

### STEP-008 · 2026-09-30 · Round 0
- **Action:** Refactored shim SQL parser per-statement (_exec was complexity 31 → all functions ≤10), extended lint:complexity scope to include it, committed all Round 0 work in 5 focused commits.
- **Artifacts:** src/shims/expo-sqlite.ts, package.json
- **Verification:** complexity gate ✓, 205+186 tests ✓, live Chrome regression pass (points 10→20 on second completion, no award on un-complete) ✓
- **Status:** done

### STEP-009 · 2026-09-30 · Round 1
- **Action:** **WI-001 resolved** — the analytics pipeline was never a stub: client `upload.ts` → `POST /api/analytics/events` → validation → SQLite works end-to-end (670 events on the server, `ad_impression`/`task_completed`/`experiment_exposure` all flowing). My R0-1 finding was wrong, misled by a stale TODO comment; corrected the comment and the wiki. All three local dev servers had died mid-round (502) — restarted, no data loss (server SQLite persisted; browser profile storage was wiped, state rebuilt).
- **Artifacts:** src/core/analytics/index.ts (comment only), docs/wiki/INDEX.md
- **Verification:** server DB queried directly; live Chrome reload drains queue
- **Status:** done

### STEP-010 · 2026-09-30 · Round 1
- **Action:** **Ads round (user request: non-intrusive but lucrative).** Added `rewards` placement (natural pause point, content-rich, outside work flows); house-ads session frequency cap (3 per placement, `sessionStorage`); StrictMode-safe impression counting (ref guard — dev CTR no longer inflated); AdSense 100px min-height (CLS guard); no-phantom-impression-when-capped fix (caught live in Chrome: capped mount was counting + tracking an unseen ad); wrote missing `docs/billing/ADS.md` (referenced by config, never existed). Test-first: 8 new tests including a red→green-verified regression test (also fixed a test-order bug: `mockClear` doesn't reset implementations, Pro gate leaked across tests).
- **Artifacts:** src/features/ads/adConfig.ts, adConfig.test.ts, AdSlot.tsx, AdSlot.test.tsx (new), src/components/RewardsView.jsx, docs/billing/ADS.md (new)
- **Verification:** 213 client + 186 server tests ✓, lint/typecheck/i18n/complexity ✓, live Chrome: visits 1-3 show ad (counter 1→3), visit 4 blocked with counter frozen ✓
- **Status:** done

---

### STEP-011 · 2026-09-30 · Round 1
- **Action:** **WI-009 Budget deep flow verified with real input events.** After browser-tool synthetic clicks could not fire React's delegated onClick (harness artifact — native listener fired, React handler didn't), wrote `e2e/budget-deep-flow.spec.ts` using genuine Playwright input: (1) income → quick-start 8 categories → Remaining = 1150.00 exact (3000 − 1850 planned) → transaction 85.50 → Food & Groceries actual updates to 85.50/300.00, Remaining unchanged (planning number by design); (2) debt simulator: two debts → snowball vs avalanche comparison renders. Both green.
- **Artifacts:** e2e/budget-deep-flow.spec.ts (new, 2 tests)
- **Verification:** 2/2 e2e green; full gate green (213 client, 186 server, lint, typecheck, i18n, complexity, build)
- **Status:** done

### STEP-012 · 2026-09-30 · Round 1
- **Action:** Round 1 close: ledger + wiki retrospective updated, committed in focused commits.
- **Artifacts:** docs/wiki/*
- **Verification:** n/a
- **Status:** done

---

## Finance model correctness + #89 merge readiness (2026-10-27)

| Step | Finding / change | Evidence |
|---|---|---|
| F-1 | `conversionMultiplier` scaled payers but not the users leaving the free pool, so any multiplier ≠ 1 created or destroyed users. Now the multiplier scales the rates. | `financeModel.test.js` "conversion keeps the free pool honest": month-1 MAU = 300 sign-ups at ×0.5/×1/×2 (failed first) |
| F-2 | Payout wire fee jumped from $0 to $15 at $100 revenue (a cliff). Now `min(fee, revenue)`. | `payoutFee` test, incl. $99.99 → $15 |
| F-3 | Break-even weighted plans by sign-up mix; payers on any day lean yearly (12/(1−renewal) vs 1/churn months). | hand calc 6/11 yearly → 24 payers, sign-up mix said 23 |
| F-4 | Income tax was a flat 10% on each positive month, no bracket, no loss offset. Now RMT: 10% to 15 UIT (S/ 82,500) and 29.5% above per calendar year, losses carried forward. | `incomeTax` test: [−200, 900, 600] → [0, 70, 120]; new year resets |
| F-5 | Workbook builder mirrors all four; Numbers recalculation matches the code to the cent for NPV, cash, drawdown, payback, payers in all 3 scenarios, the 5×5 conversion×churn NPV grid and break-even (27/32/45). | `scripts/finance/build_workbook.py`, Numbers export |
| M-1 | Merging main: #82 lint ratchet flagged 4 issues in #89's code; WelcomeBackBanner's module-level once-flag silenced every later mount (main's boundary tests caught it) → ref-based de-dupe. | lint 0, 511 + 210 unit, 131 e2e |

Trade-offs stated: loss carry-forward is unlimited inside the 36-month horizon (Peru system A allows 4 years, so no difference here); RMT's UIT is held at the 2026 value; the payout fee cap assumes Paddle deducts the wire from the payout.

---

## Backlog (queued, priority order)

| ID | Item | Priority | Blocking on |
|---|---|---|---|
| WI-001 | ~~Wire analytics flush() to a real sink~~ **RESOLVED R1** — pipeline existed; stale TODO removed; data-quality fixes shipped | — | — |
| WI-009 | ~~Budget deep-flow walkthrough~~ **DONE R1** — e2e coverage added (income → categories → transactions → debt simulator), all green | — | — |
| WI-006 | Audit task-template "why" copy for unsourced physiological claims (Huberman/BDNF/dopamine lines) — rewrite neutral or cite per research-manual §11 | P2 | none |
| WI-007 | Onboarding copy de-duplication (R0-7) + drop "Chunk 1" noise for single-task lists | P3 | none |
| WI-008 | Route-level code splitting to kill the 1.11 MB main-bundle warning | P2 | none |
| WI-010 | Tooltip "i" glyph pollutes accessible names inside labels ("Titlei") — move tooltip trigger outside label or aria-hide the glyph | P3 | none |
| WI-011 | A/B test the rewards ad placement (with-retention-guardrail) once analytics volume is meaningful | P3 | post-launch data |
| WI-004 | Competitor sweep (Goblin.tools, Tiimo, Structured, Focusmate, Todoist, TickTick, Habitica, YNAB) | P2 | QA baseline green |
| WI-005 | Round 2 planning: auth-flow pass (Clerk OTP), onboarding analytics events audit | P2 | — |

---

## Retrospective — Round 1 (2026-09-30)

| Question | Answer |
|---|---|
| What worked? | Verifying against ground truth (server DB had 670 events) before "fixing" — prevented rebuilding a working pipeline. Writing the budget e2e with real Playwright input settled the app-vs-harness question in minutes after an hour of browser forensics; the spec stays as permanent regression coverage. |
| What didn't? | Trusted my own wiki entry (R0-1) off a TODO comment without checking upload.ts first — a wrong finding survived into the backlog. Synthetic el.click() forensics burned ~30 minutes: recognize when the harness is the problem and switch to real input events sooner. |
| What to change next round? | (1) Verify wiki claims against code before acting on them — findings are hypotheses until reproduced. (2) When automation can't trigger a flow, jump straight to Playwright. (3) Audit onboarding analytics events (queue was empty after onboarding — no funnel events fired at that stage). |
| Preemptions? | New preemption: "TODO comments describing missing implementations must name the actual mechanism or be deleted" (cost a full investigation). Ads: "impressions only counted when rendered" is now enforced in code + regression test. |

---

## Retrospective — Round 0 (2026-09-30)

| Question | Answer |
|---|---|
| What worked? | Doc-first grounding → governance → baseline gates → live Chrome walkthrough caught a P0 that 391 passing tests missed (the XP bug had no test coverage on the shim's WHERE forms). Test-first fix made the class visible. |
| What didn't? | No shim test existed at all — the web persistence layer, the product's only storage on its primary platform, was untested. Also: a11y snapshot tool quirks cost investigation time (accessible-name vs value confusion) — verify against DOM before concluding. |
| What to change next round? | Add storage/persistence contract tests early; walk Budget deep flows next (highest-value untested surface); wire the analytics sink before reading any A/B results. |
| Preemptions? | Silent-success fallthroughs in compatibility layers are now a known pattern here — grep for `_emptyResult()`-style returns when adding SQL; complexity gate now covers src/shims. |

---

### STEP-CI-001 · 2026-11-02 · CI review
- **Action:** Root-caused the `sync-offline` e2e "after the pause ends by itself" failing after ~22:00 UTC. Not a test-timing issue: the fake clock's 2 h jump crosses midnight, `todayKey` changes, and `useRecurringReliability`'s day-change effect (which depended on `runCheck`, rebuilt whenever `useDB()`'s object changes) restarted the check on every render until it finished — "Maximum update depth exceeded", tab frozen. A real person leaving the Tasks screen open across midnight would have hit the same freeze. Fix: the effect is keyed on the day only and records the day it started.
- **Artifacts:** src/features/recurring/useRecurringReliability.ts, useRecurringReliability.test.tsx (regression test: new `useDB` object each render + day rollover; it ran out of memory before the fix)
- **Verification:** vitest recurring suite, full sync-offline e2e run at 22:4x UTC (7/7), lint, typecheck
- **Status:** done
- **Preemption:** effects that call a state-setting async function must not list that function's identity (built from unstable context objects) as a dependency; key them on the value that should trigger them and guard with a "started" ref.

### STEP-CI-002 · 2026-11-03 · CI review
- **Action:** `worker/test/syncClient.test.ts` "a person pausing for a whole day" failed (35–36 requests vs bound 30) when run after ~23:00 UTC. Not an app bug: the Worker's `Retry-After` is `min(3600, seconds until 00:00 UTC)` from its real clock, which is correct (the allowance resets at midnight), while the device under test runs on a hand-moved fake clock. Near midnight the Worker rightly asks for sooner returns, so a simulated 24 h costs more requests. The test mixed the two clocks. Fix: pin the Worker's `Date` to midday for that test; the ≤ 30 bound is unchanged and still means "about one request an hour".
- **Artifacts:** worker/test/syncClient.test.ts
- **Verification:** failed 36 > 30 at 23:21 UTC before the change; 14/14 pass after; tsc clean
- **Status:** done
- **Preemption:** tests that drive a device with a fake clock against the real Worker must pin the Worker's `Date` too, or they depend on the time of day they run.

### STEP-SM-001 · 2026-11-11 · Round SM-1 (implicit state machines)
- **Action:** Inventoried 14 implicit state machines (docs/state-machines.md), diagrammed them, and fixed SM-1 … SM-9: sync engine offline/pause collision; focus timer rebuilt as a pure reducer with a wall-clock deadline, a save queue, reload and cross-tab persistence, idempotent log append; tracker/timer mutual exclusion; account save lock, stale-answer guard, re-upload when the account copy is gone; rewards paid once per task/step and for full focus blocks; Daily Mode completes by intent; timer a11y (role=timer) and plural labels.
- **Artifacts:** src/core/sync/engine.ts; src/core/context/timerMachine.ts (new), TaskTimerContext.tsx; src/core/hooks/useDB.ts; src/core/utils/rewardLedger.ts (new); src/features/account/AccountSyncContext.tsx, accountSync.ts; src/features/tasks/*; src/features/timetracking/TimeTrackerContext.tsx; src/features/dashboard/DailyCommandCenter.tsx; i18n; tests beside each.
- **Verification:** each fix's test failed before the change (mutation-checked for the timer save guard, session count and tracker stop); full vitest, lint, lint:complexity (new files added to the ceiling), typecheck, i18n; Playwright with a frozen clock: block survives reload, ends on time, break starts at the deadline, tracker and timer stop each other, focus streak counts, no console errors.
- **Status:** done
- **Wiki ref:** SM-1 … SM-9


### STEP-DP-001 · 2026-11-12 · Data persistence hardening (Express/Mongo/SQLite API)
- **Research basis:** MongoDB driver connection-pool and timeout settings (pool bounded, wait-queue timeout, retryable writes); RFC 9110 `If-Match`/`ETag`/412 for optimistic concurrency; IETF Idempotency-Key header draft and Stripe's idempotent-request design; SQLite WAL + `busy_timeout` guidance; AWS Builders' Library on retries (safe only when the write is idempotent).
- **Gaps found:** (1) `PUT/PATCH` on tasks/events/budgets/transactions/debts were last-write-wins, so two devices could silently overwrite each other; (2) a retried `POST` after a lost response created a duplicate; (3) `POST /api/state` retry after a lost reply got a 409 although the server already held the same data; (4) Mongo connected with the default 100-socket pool, no wait-queue timeout, and command buffering that hid outages; (5) SQLite ran in rollback-journal mode with no busy timeout; (6) no graceful shutdown, so a deploy could cut a write mid-flight.
- **Changes:** `version` column/field on every synced entity, bumped by each write, exposed as `ETag`; optional `If-Match` makes the write a single-statement compare-and-set (412 `VERSION_CONFLICT` + current copy; Mongo and SQLite). Optional `Idempotency-Key` on `POST`, decided by a partial unique index on `(userId, idempotencyKey)`. State `PUT` treats an identical re-send at an old version as saved. `db/connectionOptions.js` (env-tunable pool/timeouts), SQLite pragmas, SIGTERM/SIGINT drain, CORS allows/exposes the new headers. Legacy SQLite databases migrate in place.
- **Not changed, deliberately:** no server-side transactional outbox, because the API has no second system to notify in the same transaction (the client already has an outbox, `src/core/sync`); the legacy client queue `backgroundSync.ts` does not yet send the new headers (it is off in single-origin builds).
- **Trade-offs:** `If-Match` is optional so older clients keep working, which means they still overwrite unconditionally until updated; a reused Idempotency-Key with a different body returns the first record rather than an error (the draft says 422); Mongo `autoIndex` stays on so the new unique index is created without a manual step, at the cost of an index build on first boot; pool defaults are reasoned, not load-tested; Mongo paths are covered by the shared contract only, no live Mongo in CI.
- **Verification:** 21 new server tests; mutation-checked (removing the version predicate and removing duplicate-key handling each fail 3 tests); `lint:complexity` ceiling extended to the new files; full server suite, lint and typecheck green.
- **Status:** done
- **Preemption:** any new write path to a synced entity must go through the repository's compare-and-set, never a read-then-write.

### STEP-HARDEN-001 · 2026-11-21 · Hardening round (drift simulation)
- **Action:** Surveyed the rules, wiki, ledger and past audits; ran the green suite under shifted time zones (Kiritimati UTC+14 failed 2 tests; Lima and Pago Pago passed); grepped the code for the same pattern and found it in streaks, recurrence and the welcome-back card. Compared routes (see PR): fix each site with `formatLocalDateKey` imported from routines (rejected: wrong module direction), one shared `dateKey.ts` (chosen), switch the whole app to a date library (rejected: new dependency for four functions, bundle budget is 330 kB). Added the lint ban, the CI time-zone job and the CI complexity step (it was not in CI), and the AGENTS.md rules for pre-execution rounds, fail-verbose, drift and repeated-issue gates; AGENT.md points to AGENTS.md; CLAUDE.md names both paths.
- **Artifacts:** src/core/utils/dateKey.ts (+test), rewards.ts (+rewards.timezone.test.ts), WelcomeBackBanner.tsx (+tests), useRecurringReliability.ts (+computeNextExpected.test.ts), AdSlot.tsx, AdminPage.tsx, src/test/timeZone.ts, src/test/utcDayKeyBan.test.ts, eslint.config.js, e2e/time-zone.spec.ts, .github/workflows/ci.yml, AGENTS.md, AGENT.md, CLAUDE.md
- **Verification:** each new test failed on the old code (rewards, banner, e2e mutation-checked by reverting the fix; recurrence shown with the old expression in Node under Kiritimati and Madrid); full vitest 1388/1388 in Kiritimati, Lima, Madrid and UTC; lint, lint:complexity, typecheck, i18n, build, bundle budget (302.5 of 330 kB) pass; Chromium e2e in America/Lima.
- **Not done / blocked:** server tests (`npm run test:server`) are not in CI: `mongodb-memory-server` downloads a MongoDB binary at run time, an external resource the project does not control, and the server is not deployed. Firefox/WebKit run of the new e2e left to CI (only Chromium is installed here, and the repo's Playwright version does not match the preinstalled browser, so a local config pointing at it was used and not committed).
- **Status:** done
- **Wiki ref:** TZ-1

#### Retrospective — hardening round (2026-11-21)
| Question | Answer |
|---|---|
| What worked? | Changing one environment variable (TZ) on a green suite found a real defect class in minutes; grepping for the pattern then found the production sites. Writing the failing test first for each site made the fix cheap to trust. |
| What didn't? | The same family had appeared three times (routines helper, e2e Flow A, CI-001/002) and each time only the single site was fixed and a comment left. A note is not a guard. Also: the first draft of my new banner test failed for the wrong reason (label text), which showed a failing test is not yet a *meaningful* failing test; check the failure message. |
| What to change next round? | Simulate the next drift axes the same way: `LANG`/locale (es-PE number and date formats), `prefers-reduced-motion`, a dependency major (run the suite against `npm update` in a scratch copy), and clock jumps over DST in a zone that has it. Consolidate the remaining duplicate date-key helpers when no other branch is touching calendar/routines. |
| Preemptions? | ESLint ban on UTC-day slicing, CI time-zone job, `useZoneAndClock`. |



## 2026-11-27 — integration and state review

- Main and three Dependabot CI runs shared the stale root Markdown allowlist failure; PR #142 keeps the intentional AGENT.md pointer and tests it. Do not rerun the old commits unchanged.
- SQL-only experiments reproduced a stale DELETE erasing a newer edit and two creates overshooting a record cap. Candidate #143 adds guarded D1 statements, version-aware client deletion and real-Worker/fake-server regression tests. Legacy cached clients remain a compatibility risk until upgraded. No migration or MongoDB pool in the shipping Worker.
- Candidate #144 removes contradictory Connection Lab skip/answer states, duplicate lesson identity and duplicate budget month identity. Added two cross-tab first-use/period tests and a bilingual choice matrix. Source-level red team in docs/state-machines.md, including unaddressed calendar link atomicity and local-only routine/social data. All latest CI runs must finish before merge.
- Claude PR #136 touches undeployed Express; do not claim its changes improve the shipping D1 backend. Review compatibility independently. Updated CLAUDE.md stack references.
- Live production could not be reached from this environment (DNS resolution failure for gylio.app); do not infer site downtime or mark deployed. No Cloudflare credential or deployment action available here. Repository runbook is the declared topology, not independent live verification.
- Next: fully green #142; reconcile three dependency branches; finish #143/#144, run combined main CI, publish preview, use existing maintainer redeploy script and verify live health plus disposable QA accounts. Revisit actual branching and learning outcomes separately.

### STEP-SM-002 · 2026-11-30 · Round SM-2 (cross-screen and cross-tab state, live browser)
- **Action:** Built on the SM-1 inventory and the 2026-11-27 audit. Added a Playwright sweep that presses every control on all nine screens, and a first-week / first-month simulation on a moving clock that opens every screen after each step. Wrote tests against the real on-device database (not mocks) for every state two screens or tabs share. Fixed SM-10 (a cleared field never saved), SM-11 (task/event links left dangling; repaired on calendar open), SM-12 (routines and social plans: stale writes, no following of other tabs), SM-13 (reminders left firing after delete) and SM-14 ("1 days" and the other missing singulars, with a guard test). Merged Dependabot #141 and #130, brought #136 level with main. Wrote `docs/STACK.md`.
- **Routes compared:** for SM-11, (a) one atomic transaction around event and task, (b) repair on read. Chose (b): it also heals data the old bug already damaged on people's devices, which (a) cannot; (a) stays the follow-up. For SM-12, (a) a version column and compare-and-set in the local database, (b) read the saved row inside the write and follow other tabs' saves. Chose (b): the local database has no concurrent writers within one tab and a transaction is one synchronous save, so a version column would guard nothing that re-reading does not. For the Playwright WebKit double fetch in #139, (a) loosen the test, (b) leave the PR. Chose (b): without a WebKit to run, loosening a test that guards double downloads would be guessing.
- **Artifacts:** src/core/hooks/useDB.ts, src/features/calendar/{hooks/useCalendarData.ts,utils/linkRepairs.ts}, src/features/routines/hooks/useRoutines.ts, src/features/social/hooks/useSocialPlans.ts, src/components/RewardsView.jsx, i18n catalogs (en, es-PE), src/i18n/plurals.test.ts, e2e/click-everything.spec.ts, e2e/usage-simulation.spec.ts, docs/STACK.md, docs/state-machines.md, docs/wiki/INDEX.md
- **Verification:** each new unit test failed on the old code; five behaviours mutated in a copy and each failed its test; sweep: all nine screens, no page or console error, no failed app request, no unnamed control; simulation passes; full unit, lint, complexity ceiling, type check, i18n parity, build; Chromium e2e.
- **Not done / blocked:** WebKit and Firefox are not installed in the sandbox (download blocked), so PR #139 (Playwright 1.65, WebKit reports the Spanish catalogue request twice) is left open. `gylio.app` does not resolve from the sandbox, so nothing here is a live production check, and the production redeploy needs the maintainer's Cloudflare token typed at a prompt.
- **Status:** done, awaiting CI
- **Wiki ref:** SM-10 … SM-14

#### Retrospective — round SM-2 (2026-11-30)
| Question | Answer |
|---|---|
| What worked? | Driving the app through a week and a month with the clock moved found the plural defect, the stale-tab defects and the overdue-task gap in minutes, none of which the one-screen specs could see. Running tests on the real database instead of a mock found the cleared-field bug, which the earlier rounds' mocks had hidden. |
| What didn't? | The first sweep pressed the language select and switched the app to Spanish, so every later label lookup failed and it reported 4 controls pressed per screen while looking green: a sweep must print how many controls it listed and pressed. Editing source files while the full e2e ran made the dev server reload under two tests. |
| What to change next round? | Do not edit under a running e2e. Decide the "earlier unfinished task on Today" question. Make the event/task link one transaction. Get a WebKit to run #139. |
| Preemptions? | `plurals.test.ts`; `useDB.clearFields.test.tsx`; the sweep reports listed/pressed counts and fails on an unnamed control. |

## Round BAR-1 (2026-12-01): world-class bar review

### STEP-BAR-1 · 2026-12-01 · BAR-1
- **Action:** scored the repo against a 19-dimension bar; added fast-check property tests (date keys, analytics validator, experiment assignment), `analysis.ts` (sample size, sample-ratio mismatch), `docs/billing/AB_TESTING.md`, `scripts/smoke-live.mjs` and a 30-minute synthetic-monitor workflow.
- **Artifacts:** `docs/wiki/world-class-bar-2026-12-01.md`, files above.
- **Verification:** unit and worker tests; property tests run in UTC, Lima and Kiritimati; the validator test checked by mutation (removing the 100-character cap fails it); the monitor checked against a local server in good and broken states. Not verified live: `gylio.app` unreachable from the sandbox and the owner's browser pane.
- **Status:** done; live verification blocked on the production redeploy.
- **Retrospective:** worked: mutating the code by hand exposed a test that could not fail. Did not: a generator that leaned on the functions under test produced a false failure first. Next round: client errors and web-vitals through the existing analytics path.


## 2026-12-01 — Research notebook governance and source drift
- **Action:** Preserve shared engineering policy, add lowercase root agent.md, point CLAUDE.md and AGENTS.md to it, and retire case-colliding AGENT.md. Add a lint alias and CI negative control for the real complexity rule. Keep private experiment artifacts outside this public app repository.
- **Round 1 / methodology:** Explicit pass/fail denominators, independent human calibration, blinded order-swapped evaluations and matched experimental units are binding. Live scientific evidence still required; no release claim.
- **Round 2 / state:** Prefer self-contained versioned notebook source. Recovery wrappers must be scoped and restored on failure; identity and journal transitions must survive restarts. Offline recovery fixtures passed; missing original notebook source remains a blocker to cold-start testing.
- **Round 3 / resilience:** Independent privacy and artifact verification; retry only classified transient reads. Archive ambiguity regression failed on the old recovery code and passed after correction; no live provider authentication exercised.
- **Round 4 / UX:** Run = intended execution using configured services, no redundant flags or key prompts. Preserve product end-user opt-in. Repository CI and actual live notebook run not yet verified.
- **Trade-off:** Case-safe rename instead of two case variants; retain existing complexity caps rather than broaden legacy debt. Private notebook fixes delivered separately, not committed to a public repo. No production deployment implied.
- **Verification:** CI agent-contract test checks actual file links/case and accepts complexity 10 but rejects 11 using ESLint. Full repository CI pending; local git checkout unavailable due DNS. No browser/UI changes in this PR.
- **Status:** in-progress (PR review and CI required).

### STEP-BAR-2 · 2026-12-07 · BAR-2
- **Action:** live check of gylio.app (6 of 6); client error and Core Web Vitals telemetry with an admin panel; `docs/SLO.md` and `scripts/slo-report.mjs`; Lighthouse workflow (warn-level); `GET /api/admin/health`; separation doc line numbers updated for the shifted routes.
- **Artifacts:** `src/core/analytics/health.ts`, `src/features/admin/HealthSection.tsx`, `worker/src/health.ts`, `docs/SLO.md`, `.github/workflows/lighthouse.yml`, `lighthouserc.json`, wiki update in `world-class-bar-2026-12-01.md`.
- **Verification:** unit and worker tests; headless Chromium against a build with uploads on showed `web_vital` and `client_error` posted and an email address in an error message not sent. Lighthouse workflow failed twice in CI with NO_FCP (LH-1) and is manual-only until fixed.
- **Status:** done; budgets and real-user figures need a week of traffic.
- **Retrospective:** worked: the separation test caught my route move at once and the fix was mechanical. Did not: I trusted the monitor's written cadence; the run history showed a third of a percent of it (MON-1). Next: read delivery data before writing an SLO on it.

## Round D1-1 (2026-12-11): Worker and D1 limits audit

### STEP-D1-1 · 2026-12-11 · D1-1
- **Action:** checked the six Workers/D1 audit findings (written against 2607e3c) against current main. Five held, one held only in part. Fixed: D1's own daily-limit refusal now gets the 503 `SYNC_PAUSED` answer (and latches shedding until the re-check) instead of a retryable 500; "overloaded" gets 503 `DATABASE_BUSY` with `Retry-After: 30`; health is one statement and tells "out of allowance" from "missing"; admin analytics reads only the props the summaries use, in pages of 5,000; export streams records in pages of 100; a daily cron deletes analytics older than 365 days (the owner's choice, 11 Dec 2026).
- **Not changed, on purpose:** erasure stays one batch. The audit called it unbounded, but `MAX_RECORDS_PER_USER` (5,000) caps it, and a resumable 202 protocol has no client. Health stays outside the shed, so it can still report the shed.
- **Routes compared:** analytics as (a) SQL aggregates, (b) the same JS summaries over narrowed rows. Chose (b): the dashboard output stays byte-for-byte the summaries' and the old server's, and a property test can compare it with the reference; (a) would fork the logic. Export as (a) one query with a byte cap, (b) a paged stream. Chose (b): a cap would hand someone an incomplete copy of their data.
- **Artifacts:** worker/src/{d1Errors,analyticsQuery,retention}.ts, worker/src/{index,usage}.ts, worker/wrangler.jsonc, worker/test/d1Limits.test.ts, worker/test/node/{config,separation}.test.ts, docs/DATA_SEPARATION.md
- **Verification:** worker tests and type check. Mutations each failed a test: dropping any one kept prop key (six tried), the keyset tie-break, the export's second page, the refusal latch. The old four-probe health fails the one-statement test.
- **Status:** done, awaiting CI. Needs the production redeploy to take effect.

#### Retrospective — round D1-1 (2026-12-11)
| Question | Answer |
|---|---|
| What worked? | Checking each claim against the code before fixing: erasure turned out to be bounded already. Mutating the narrowed-props list showed the first random generator almost never drew a countable web vital, so the test passed with a key missing. |
| What didn't? | A JSON-size bound written from typical values: control characters escape to six bytes, so the first "under 30 MB" claim was wrong for hostile input. Paging fixed it. |
| What to change next round? | Generators for equivalence tests draw the domain values the code branches on, not free strings. |
| Drift to watch | A new key read in summarize.ts or health.ts must be added to `KEPT_PROPS`; the property test fails if not. If `MAX_RECORDS_PER_USER` is raised far above 5,000, revisit erasure. |

### STEP-CI-003 · 2026-12-11 · Failed CI runs since November, by cause
- **Action:** read the failed jobs of all 42 failed runs since 2026-11-01 and the job queue times of December. Nine causes; the open ones are fixed or guarded here, the rest were fixed by named commits.

| Cause | Runs | Status and guard |
|---|---|---|
| A new critical advisory (MongoDB driver via Mongoose) in the legacy server failed "Dependency security gates" on every pull request at once; the same happened with proxy-addr in October | 10 | Fixed by #157. Daily `dependency-watch.yml` on main, so a new advisory is a red run on main (emailed) before it fails pull requests that did not cause it. `scripts/audit-budget.mjs` names package, advisory and fix version |
| The gate read only the legacy server; the shipped app has a high react-router 6 advisory (GHSA-x8j4-g9rr-8j87, ReDoS in matchPath) that no check saw | 0 | The budget now covers app, Worker and server. Fixed by react-router-dom 7.18.7 (claude/react-router-7); first-load JavaScript 304.2 to 313.8 kB gzipped |
| The gate passed when `npm audit` itself failed (no registry): `|| true` wrote an error object that read as zero advisories | 0 | Fails closed with npm's reason |
| WebKit `language-loading.spec.ts` saw the language file downloaded twice: WebKit fetches again when `import()` starts while the index.html preload is in flight; failed every dependabot run | 10 | Fixed by #155 (44494fb) |
| `usage-simulation.spec.ts` Rewards race, Chromium | 2 | Fixed by #155 (baa9d1c) |
| Budget text changed to "spent of planned"; WebKit e2e still matched "/" | 1 | Fixed by #160 (b90c3d0) |
| Tour card covering its target in WebKit, `repositoryTop` test after AGENT.md, Pages asset parser, route problem page, complexity, sync-offline midnight | 12 | Fixed on main before this round (later runs green; STEP-CI-001, STEP-HARDEN-001) |
| Lighthouse NO_FCP (LH-1) | 2 | Served by vite preview at / instead of lhci's static server at /index.html, three runs completed in the runner's Chrome 158 and Playwright's Chromium 156, every warn-level budget met; which of the two differences mattered was not isolated. `scripts/paint-probe.mjs` runs first (first contentful paint at 136 ms). Back on pull requests and main. Its reports were never uploaded: upload-artifact skips dot-folders, so `.lighthouseci/` became `lighthouse-reports/`, guarded in `ciWorkflows.test.ts` |
| Checks never started on a stacked pull request (`pull_request: branches: [main]`), and queued up to 2 h on December 11 (median 14 min, p90 63 min over 167 jobs; 17 of the plan's 20 runners busy) | n/a | Trigger takes every base. Documentation-only pull requests skip the browser and time-zone jobs (`scripts/ci-scope.mjs`). Every job has `timeout-minutes` (Pages had none), checked by `src/build/ciWorkflows.test.ts` |

- **Artifacts:** `.github/workflows/ci.yml`, `dependency-watch.yml`, `pages.yml`, `lighthouse.yml`, `lighthouserc.json`, `scripts/audit-budget.mjs`, `scripts/ci-scope.mjs`, `scripts/paint-probe.mjs`, `src/build/auditBudget.test.ts`, `ciScope.test.ts`, `ciWorkflows.test.ts`.
- **Verification:** the new workflow tests fail on main's workflows (no PR trigger for other bases, two Pages jobs without a limit); the budget script exits 1 on the pre-#157 server lock with the MongoDB advisory named, 0 on main, 1 on an npm error report.
- **Not done:** Playwright `workers: 1` in CI keeps each browser job at 10 to 16 minutes, and raising it was not tried because the flake history is in exactly these suites.
- **Preemption:** push main into open branches one at a time, not all at once; each push starts seven jobs.

### STEP-CI-004 · 2026-12-11 · WebKit jobs cancelled by a slow package mirror

- **Cause:** `npx playwright install --with-deps` fetches about 176 MB of system packages (186 new) from the Azure Ubuntu mirror on every browser job. Usually that takes 4 seconds at about 50 MB/s; twice on Dec 11 it took 10 to 15 minutes on the same runner image (ubuntu-26.04, 20261129.15.1). On #159 (run 48790412824) the audit then started with 15 of 30 minutes left and was cancelled at test 239 of 262 with every test passing. On #168's first version the new 10 minute install limit failed the install step by name, which showed the mirror, not the suite, as the cause.
- **Change:** the Chromium, Firefox and WebKit jobs run in `mcr.microsoft.com/playwright:v1.64.1-resolute` as user 1001, which has the browsers and their system packages, so no install step remains. Each audit step has its own limit (Chromium 15, Firefox and WebKit 25) and the job limits add 10 minutes for the image pull and the other steps (25 and 35). Lighthouse still installs Chromium for its paint probe, now with a 10 minute step limit inside a 20 minute job.
- **Guard:** `src/build/ciWorkflows.test.ts` fails when a job runs the e2e suite outside the Playwright image of the version in `package-lock.json`, when its audit limit does not fit inside the job limit, or when a job installs browsers without a step limit. `browserMatrix.test.ts` checks the matrix job uses the image.
- **Trade-off:** a Playwright upgrade must change the image tag in two places in `ci.yml`, which the guard enforces, so a Dependabot bump of `@playwright/test` fails until the tag follows. The image is pulled from Microsoft's registry, a different source from the Ubuntu mirror that failed. Fonts and system libraries now come from the image, so a layout measurement could shift once; the first runs on this branch are the check.

### STEP-CF-001 · 2026-12-12 · Cloudflare daily request and log limits, and GitHub Actions use

- **What happened:** the Cloudflare account went over the Workers Free allowance of 100,000 requests on Dec 11 (reset 00:00 UTC Dec 12) and over its Workers Logs allowance. The allowance is per account, so PyArcana's Worker counts toward it if it is on the same account; the per-script split is only in the dashboard.
- **What can count:** only `/api/*` runs the Worker (`run_worker_first`); the site's files are free and keep loading past the limit, when `/api/*` answers 429 (Cloudflare's static-assets billing page, read 2026-12-12). Sync already backs off on 429 and 503 (`src/core/sync/policy.ts`). CI, Lighthouse and the e2e suite never call gylio.app; the synthetic monitor makes 2 requests every 30 minutes, about 100 a day.
- **Cause found in code:** analytics upload sent every 20 seconds while events were queued and retried a refused send at the same pace, ignoring Retry-After. The Worker refuses analytics from half of any daily allowance (`analyticsAllowed`), so past 50% every open tab sent about 4,300 requests a day, which fed the count that kept analytics refused. A 403 retried the same way forever.
- **Change:** `src/core/analytics/upload.ts` sends every 60 seconds and on leaving the page, waits the server's Retry-After (at least a minute), otherwise doubles from one minute to 30 minutes with jitter, and stops for the page after a 403. `worker/wrangler.jsonc` keeps Workers Logs but turns off the invocation log written for every request; every `console.error` is still kept (`head_sampling_rate: 1`), and request counts stay in the Worker's Metrics.
- **Guard:** `upload.test.ts` (Retry-After honoured, 429 waits, 403 stops, reset after success, doubling and parsing); `worker/test/node/config.test.ts` pins the observability block.
- **Not ours to change:** a WAF or rate-limiting rule for `/api/*` against bots, the route's fail mode, and the plan. Bots that call `/api/*` still count; the Worker cannot refuse a request before it is counted.
- **GitHub Actions:** about 2,900 job minutes on Dec 11 across 100 runs (CI 2,781), but the repository is public, so standard runners cost no minutes and do not count toward the account's quota. CI already cancels superseded runs and skips browser jobs for documentation-only changes.

### STEP-DEPLOY-001 · 2026-12-12 · The deploy check counted the uptime monitor as CI

- **Finding:** stage 3 of `redeploy.sh` judged every check run on the commit. Scheduled workflows attach their checks to main's newest commit (the synthetic monitor's `smoke` sat on 1a0bd71 beside CI's jobs). If gylio.app is down, the monitor fails, and the deploy that would fix the site stops with "CI is not green". A monitor run still going stopped a deploy for a minute at random, and the daily dependency watch would do the same on a new advisory.
- **Change:** `ci-status.mjs` also reads the workflow runs for the commit and sets aside the checks of runs started by `schedule` or `workflow_dispatch`, naming them in its line. When GitHub will not list the workflow runs, nothing is set aside, so the check is never looser than before. The runbook's D1 block fetches `main` first, and D2 has a one-line check that gylio.app serves the commit just pulled.
- **Guard:** three tests in `worker/test/node/deploy-scripts.test.ts` (a failed monitor is set aside and named; a failed push check still stops, and so does the monitor when the workflow-runs answer fails; a commit with only the monitor has no CI). Each of three mutations failed them: keeping all runs, also setting aside `push`, and setting aside on an error answer.
- **Trade-off:** two unsigned GitHub requests per deploy instead of one (60 an hour allowed). A check from a hand-started run of the CI workflow itself would also be set aside; CI has no hand trigger today.

### STEP-BAR-301 · 2026-12-12 · A/B readout and activation in the admin analytics

- **Why:** the world-class bar review (`docs/wiki/world-class-bar-2026-12-01.md`) scored experiment rigor and reporting at 3 because nothing applied the split check and the planned size to the live funnel rows, and listed activation as the first missing business number.
- **Change:** `src/features/experiments/readout.ts` reads each test the way `docs/billing/AB_TESTING.md` says: split check first (no result while it fails, including a defined variant with no views), nothing before every variant reaches the planned size (`PLANNED_PER_ARM` = 7,600, the number the admin note already quoted, now read from the code), then one comparison against the control with a two-sided pooled test and a Bonferroni threshold for tests with more than one variant. The admin analytics shows one sentence per test and an activation table (share of sessions that completed a task or made a routine).
- **Guard:** `readout.test.ts` checks p-values against reference values computed outside the code and each verdict; mutations that drop the split check, the size gate, the Bonferroni adjustment or the leader choice each fail a test. `AnalyticsTab.test.tsx` checks the rendered sentences.
- **Contract:** `src/core/analytics/contract.test.ts` sends every event name the app defines through the app's own `track` and `uploadOnce` into the Worker's own `validateEvents`, and fails if one is dropped or loses its id; the Worker drops a name it does not accept without an error, so this drift would otherwise only show as a missing row in a report. Narrowing the Worker's name or session pattern fails it.
- **Properties:** `src/features/budget/utils/budget.properties.test.ts` checks over generated budgets that totals split by type add up to the whole, that progress stays in range and spending exactly the plan is not over, and over generated debts that paying more never lengthens a paid-off plan, that interest-free debts cost nothing, and that paying the highest rate first never costs more interest than the smallest balance first. Its first run found that a plan whose payment does not cover the interest reports the month it gave up, not a payoff month; the payoff panel already shows such a plan as not paid off, so the properties compare months for paid-off plans only. Reversing the avalanche order or counting equal spending as over each fail a property.
- **Payoff property follow-up:** #153 reproduced a one-cent residual at month 20 that the simulator already treats as paid off. The lower bound now allows the existing one-cent tolerance per debt, while the upper bound and zero-interest assertions stay in place. A deterministic one-cent example failed with the previous bound and passed with the corrected one. All six properties passed with 2,000 seeded trials each.
- **Trade-offs:** the planned size is one number for every test unless a per-test plan is written in `PLANS`; sizing from the control's live rate would adapt but is a form of peeking. Activation counts tab sessions, not people or first visits, because events carry no device id by design; a per-device cohort is the owner's privacy decision. Bonferroni is conservative for three arms; Holm would find slightly more, at the cost of a less obvious rule.
- **Review fix (Codex, two findings):** the analytics count exposures by session while a person keeps one variant across sessions, so p-values over sessions are too small, and a rolling window recomputed on every visit allows repeated looks. On session counts the readout now stops at "planned size reached" with the observed difference and no significance call; the Bonferroni verdicts run only on counts by assigned person (`readExperiment(rows, name, 'person')`), which needs a per-test pseudonymous id in exposure events, a privacy decision for the owner. Guard: a 15-point difference on sessions stays `plan_reached`; three mutations (dropping the gate, defaulting to people, picking the wrong arm) each fail it.

### STEP-BAR-302 · 2026-12-12 · Screenshot comparison, Lighthouse medians, mutation testing, threat model, error log line

- **Why:** the world-class bar review scored visual regression and mutation testing 1, performance budgets 2 and the threat model 3, and the per-request log turned off in STEP-CF-001 left an unexpected error with no route attached.
- **Screenshots:** `e2e/visual.spec.ts` (six screens, phone and desktop, Chromium, Lima zone, fixed clock). Reference images live in the Actions cache, written by each push to main, which then checks that a second run matches them; a pull request compares with the newest main. `ciWorkflows.test.ts` fails if a pull request could write the cache or main stopped checking its second run.
- **Lighthouse:** `scripts/lighthouse-summary.mjs` prints the median of the three runs against each budget in the log and job summary (`lighthouseSummary.test.ts`); budgets move from warnings to errors once these medians are read.
- **Mutation:** `.github/workflows/mutation.yml`, weekly and on changes to its setup, Stryker over the money, sync, experiment, reward and calendar-form rules, with the score and every undetected change in the job summary (`scripts/mutation-summary.mjs`, `mutationSummary.test.ts`). Its first run stopped before mutating: Stryker runs tests in worker threads, where assigning `process.env.TZ` does not move the zone, so the zone-switching tests failed (the case `src/test/timeZone.ts` already warned about). `vitest.mutation.config.ts` runs only the tests of the mutated modules; the date module is left out because its tests switch zones, and the time-zone CI jobs keep covering it.
- **Threat model:** `docs/THREAT_MODEL.md`, STRIDE over every route with the guarding test per threat; `src/build/threatModel.test.ts` fails when a route has no row, a named guard is missing, or app code writes HTML into the page.
- **Error log:** `worker/src/errorLog.ts` writes one JSON line per unexpected error with route pattern, method, error class, a 200-character message and the cf-ray id, never ids from the path, bodies or user ids (`worker/test/node/errorLog.test.ts`). Line numbers in `docs/DATA_SEPARATION.md` moved by one for the new import.
- **Trade-offs:** reference images are not reviewed in git, so a change merged to main becomes the new reference without a person looking at the image; the diff images are in the pull request's evidence. Screenshots cover one browser and English. Stryker is installed per run, not in `package.json`, so Dependabot does not update it. Mutation runs are weekly, so a test that stops failing is found within a week, not on the pull request.
- **First numbers (run on 23efa15):** mutation 78.7% of 939 mutants (debt payoff 51%, experiment analysis 73%, sync conflict 100%); Lighthouse medians speed 0.99, largest paint 651 ms, layout shift 0.045, blocking time 0 ms, accessibility and best practices 1.00. Budgets moved from warn to error at Google's limits (accessibility at 1, best practices at 0.95); the mutation run now fails below 75. A Lighthouse failure on main blocks `redeploy.sh` stage 3 like any CI check, which is the point of an enforced budget; the weekly mutation run is set aside there once #172 merges.

### STEP-ADMIN-001 · 2026-12-12 · Give Pro with an access grant, after PyArcana's grants

- **Finding:** main could already let testers and invited people sign in while sign-up is closed (#164), but nobody could get Pro on gylio.app: the app asked for Pro only in the legacy billing build, and the Worker had no answer for it. Friends, family and testers would all see the free tier.
- **Change:** a grant can give Pro while it lasts (`pro`, migration 0006). `GET /api/me/entitlement` answers Pro for admins and for a live Pro grant naming the person's sign-in id or session-token email, to the last end of several. The Cloudflare build asks it on open and at most every ten minutes on focus. PyArcana's idempotency key (`requestId`, unique per admin) makes a double click one grant; a reused key on a different request is 409. The audit row records `pro`. The console has a tick box and marks Pro grants. Policy and the differences from PyArcana: `docs/ADMIN_ACCESS.md`.
- **Guard:** `worker/test/access.test.ts` (9 new tests), `AccessTab.test.tsx` (4 new), `EntitlementContext.test.tsx` (2 new), `docs/DATA_SEPARATION.md` and its line test. Each of nine mutations failed a test: Pro without the tick, Pro after revoke or expiry, ignoring the length on a replay, keys shared across admins, ignoring a no-end grant, a new key on every retry, asking the Worker on every focus, and not asking the Worker at all.
- **Trade-off:** a grant's clock starts when the admin makes it, not at the person's first sign-in as in PyArcana, so grant after they sign in to give a full period. A revoke ends Pro on the next ask, which can be up to ten minutes on an open tab, or the next app open.
- **Validation:** the validation kit (`/mnt/project-files/validation-kit/`), Tier 2: three blind failure-mode reviewers and a re-prover on each half of 9 claims, 5 planted false claims, 1 canary and 6 controls. Every plant was caught (5 of 5), the canary stayed unresolved, the controls came out right, and agreement was 0.93. One real finding: my claim that every non-admin gets 403 was too broad, since someone with no account gets 503 `SIGNUP_CLOSED` first while sign-up is closed (access rule unchanged; key corrected, wording fixed in `docs/ADMIN_ACCESS.md`). The reviewers also found four test gaps, now closed: no test pinned the grant and audit row as one batch, the migration's default of 0, the billing build winning when both flags are on, or every admin route refusing a Pro holder. Each new test fails on the mutation it targets. A second pass (two reviewers and a re-prover per half, 4 more plants, all caught) found the corrected wording still too broad: someone with a live grant but no account gets their account on that call and then 403, not 503. Wording fixed again and a test added for a first-time grant holder on every admin route; no reviewer found a way for a non-admin to reach an admin handler, including encoded and doubled-slash paths. A third pass (3 of 3 plants caught, agreement 1.00) confirmed the access rule and narrowed one doc sentence (health and `/api/me` stay open during a sync pause). Codex's review then found a real hole: after the last grant is revoked the Worker answers `/api/me/entitlement` with 403 `ACCESS_ENDED`, and the app treated that like an outage and kept the saved Pro for good. The app now drops saved Pro on `ACCESS_ENDED` or `SIGNUP_CLOSED` and keeps it through other failures; the test fails if either half is removed.
- **Integration check:** the merged threat model initially omitted `/api/me/entitlement`. Added the route and its existing access-test guard. The inventory check failed before the update and passed afterward.

### STEP-GROWTH-001 · 2026-12-14 · Say what GYLIO is above the account forms, and mark the first finished task

- **Why:** Pablo asked to apply Rory Sutherland's "optimize for surprise" and Alex Hormozi's offer ideas to the app. A visitor without an account who opens gylio.app is sent to `/sign-in` (`RootRedirectAuthed` in `src/App.jsx`), where the only content is the sign-in form, so nothing says what the app does or that its main parts are free. The first finished task showed the same win card sentence as any other day.
- **Change:** `src/features/auth/AccountIntro.tsx` puts two sentences above the sign-in and sign-up forms: what the name stands for, that tasks, calendar and budget are on the free plan (the free plan's list in `billing.en.json`), and that a big task can be broken into small steps. The first task added to a loaded, empty list gets one more sentence after "Added to Today." (the existing `win.firstTask.sub`). When the task checked off is the first finished one in the list, the person is told so (`tasks.firstTaskDone`): on the win card when it also finishes today, and as a toast when other tasks for today are still open; `isFirstCompletion` in `taskViews.ts` decides it from the list. `all_today_tasks_done` and `task_completed` carry `first` so the first win can be counted.
- **Guard:** `AccountIntro.test.tsx` (intro above the form on both pages, English and Spanish), `taskViews.test.ts` (four `isFirstCompletion` cases; dropping the "no other task done" check fails one), `TaskList.test.tsx` (first-task toast, no first-task sentence while the list is loading, the first-win sentence on the card and as a toast when today still has open tasks, its events, and no extra sentence once another task is done).
- **Trade-offs:** "first" is read from the list as it is, so someone who deleted every finished task, or who opens the app on a new device before sync has pulled their history, would see the first-task and first-win sentences again. The sentence says "in your list" rather than "in GYLIO" for that reason. A stored flag would avoid it but adds a personal-data key to the device-removal and sync lists. A list that failed to load also looks empty, so the first-task sentence can still show after a failed load; `useTasks` does not report a failed load, and adding that was left out of this copy change. The intro adds about four lines above the form on a phone.
- **Chrome pass: not done.** AGENTS.md asks for one each round. This session (and the review-fix session) had no Chrome and no installed packages, so the sign-in and sign-up intro, the first-task toast, the first-win card and toast, and the `first` property on `task_completed` and `all_today_tasks_done` in the upload request have not been seen in a browser. CI runs the unit suites and the six screens in `e2e/visual.spec.ts`, which do not include the changed views. Owed before merge: /sign-in and /sign-up at phone width in English and Spanish, the first task added, the first task checked off with one and with several tasks planned for today, and the network tab for both events.
- **After review (2026-12-14):** the first-win sentence now also shows, as a toast, when the first finished task leaves other tasks open for today (before, only a one-task day saw it); the first-task sentence and `isFirstTask` wait for the list to load; the intro copy names the free plan as the subject and says "small steps" in English and "dividir ... en pasos" in Spanish, the same verb as the "Dividir en pasos" button; the first-win sentence moved to `tasks.firstTaskDone` and says "in your list" instead of "in GYLIO".
- **Retrospective:** the review caught that the first-win sentence hung on the all-done card and so missed the most common first session, and an empty-while-loading list read as a new user; next round, test each "first" moment with a several-task day and a loading list from the start, and get a Chrome pass in before asking for review.
- **Plan:** the ranked list of further changes, including the ones that need Pablo's decision (a public landing page, a waitlist while sign-up is closed, guarantee, naming), is in the growth plan Pablo holds (gylio.md, 2026-12-14).

### STEP-BAR-401 · 2026-12-15 · Generated-input tests for the sync conflict rule

- **Why:** the world-class bar review (BAR-3) held property testing at 3 because sync conflict resolution had only hand-picked cases.
- **Change:** `src/core/sync/conflict.properties.test.ts` checks `decide` over generated clocks and operations: an edit survives a remote delete, a losing edit is always kept, the later change wins, a tie goes to this device, an absent record is recreated only from an edit, and two deletes end as gone.
- **Guard:** three mutations each failed a test: dropping the edit-beats-delete rule, `>=` changed to `>` (needed an explicit tie property, because random clocks almost never tie), and `keepLoser` forced to false.
- **Not done:** the same treatment for the engine's retry and coalescing logic, the phone-profile Lighthouse run, and the admin API shape contract. Other gaps in the review need the owner (screen-reader pass, probe cadence, per-test ids).

### STEP-BAR-402 · 2026-12-15 · Re-evaluation round: retry and contract properties, phone Lighthouse, tabs load on demand

- **Pass first:** `main` was green (lint, complexity lint, i18n, build, 1,825 tests). A Chromium pass over the built app on a phone and a desktop viewport, through onboarding and all seven tabs, found no console errors or warnings, no failed requests and no sideways scroll.
- **Finding PERF-2:** Lighthouse's default phone profile (slow 4G, 4x slower processor) had never been run. Before: score 0.91, first paint 2.5 s, largest paint 2.89 s, over Google's 2.5 s "good" limit; the desktop gate had hidden it. Cause: every tab was in the one 637 kB (176 kB compressed) main file.
- **Change:** Calendar, Budget, Rewards, Settings, Social, Connection Lab and Routines load when opened (`OnDemand`, as Pricing and Legal already did); Tasks stays in the main file because it is the first screen. The main file is now 394 kB (112 kB compressed). After, three runs: score 0.94 to 0.95, largest paint 2.58 to 2.59 s, layout shift 0.004 to 0.068, blocking time 23 to 48 ms. Still about 0.08 s over the limit.
- **Why not further:** the remaining time is the English text file (48 kB compressed) that the app waits for before it draws, and the render-blocking stylesheet. Splitting the text by screen changes how every string is loaded and is its own piece of work; it is the next step if the phone budget should fail rather than warn.
- **Guard:** `lighthouserc.mobile.json` and a phone-profile step in the Lighthouse workflow: layout shift, blocking time, accessibility and best practices fail, score and largest paint warn (a shared runner moves them), medians in the job summary. Not yet run on CI.
- **Properties:** `policy.properties.test.ts` (retry waits stay within floor, cap and spread; backoff never shrinks; Retry-After never negative; any answer yields a verdict and a pause is in the future; only 2xx is ok). Five mutations each failed a test; one (a past HTTP date) survived until a dedicated date property was added.
- **Contract:** `adminContract.ts` lists the fields the admin screens read; `adminContract.types.ts` fails the compile when a list and the app's type differ; `worker/test/adminContract.test.ts` checks the Worker's real answers for grants, analytics and health against the lists. Renaming a Worker field, or a field in the app's type, each failed.
- **Not covered:** feedback answers (optional fields need a different check), and the engine's outbox coalescing.
- **Trade-off:** the Worker's test project now compiles two app files; the lists were kept import-free so it does not compile the app's API module.
- **Firefox finding (CI, run 49431439793):** with the tabs lazy, the click-everything sweep failed in Firefox on every screen with "error loading dynamically imported module" (reproduced locally; it passes on main). Plain clicking through the tabs in Firefox showed no error, so the failure comes from presses in quick succession while a tab's code was still downloading in the unbundled dev server. A change to the test that waited for the network to settle before reloading did not help, so it was dropped. Fix: the other tabs start downloading when the browser is idle after the first screen (`preloadTabs` in `src/App.jsx`), which also removes the loading line on first open. The sweep then passed in Firefox (9 of 9) and phone Lighthouse was unchanged (score 0.93 to 0.94, largest paint 2.58 to 2.61 s, blocking time 24 to 65 ms).
- **Not isolated:** the exact request that fails in the dev server; the production build bundles the tabs into a few files and is not affected in the same way, but a tab download that fails in production (offline, or a stale file after a deploy) shows the tab's error page, as Pricing and Legal already do.

### STEP-ROUND-2026-12-23 · Triage of the UX report (2026-12-20) and red team (2026-12-17) against main

- **State checked:** no open pull requests; main at `e20bd08` is green (lint, typecheck, 1,863 app tests, 140 Worker tests run again today); the synthetic monitor passed on every run since 2026-12-22.
- **UX report findings already fixed on main (re-verified in a phone-width Chromium pass of the production build, 390x844, fresh profile, no console errors or warnings):** 3 (one "Add Task" button; the other text is a field label), 4 (one "Title is required." line), 6 (a single group of tasks gets no "Chunk 1" label, covered by `TaskList.test.tsx`). Finding 2's Clerk bot-protection CSP block is fixed in source (#183) and reaches gylio.app only on the next deploy (`worker/scripts/redeploy.sh`, owner step).
- **Still open, each needs a product decision:** 1 (a preview or "try without an account" before the sign-in wall; `AccountIntro` only adds two sentences), 7 (the mobile nav still wraps to two rows; a bottom bar or "More" menu changes navigation for everyone), 8 (budget first-visit length), 10 (Rewards defaults to Enabled; ask during onboarding or keep the default). Cloudflare Insights is blocked by the CSP on purpose: turn off automatic Web Analytics injection in the Cloudflare dashboard instead of widening the policy.
- **Not verified:** the signed-in production app, Spanish, desktop width, keyboard-only and screen reader passes. A service worker registration error seen on production on 2026-12-20 did not reproduce (the file serves 200 today); recheck after the redeploy.
- **Red team 2026-12-17 follow-up:** re-read every numeric query parameter in `worker/src/index.ts` (`days`, `since`, `limit`): each is validated or falls back to a safe default; no new finding. Owner items unchanged: Cloudflare rate-limit rules on `/api/*` and `POST /api/analytics/events`, the cleanup query for invented entity rows, and the CSP `unsafe-inline` / `unsafe-eval` tightening.

### STEP-ROUND-2026-12-24 · Continuous improvement run: data safety, reminders, offline, budget, calendar

- **Lenses:** server limits against form limits, restore under a full disk, keyboard focus, every saved setting against what acts on it, the service worker's cache rules, running a flow twice, dates that cross midnight.
- **Fixed, each with a test that failed before:** text past the Worker's length limit was saved locally and refused by sync (PR 190); a restore that ran out of space wrote half the data; the celebration card did not take keyboard focus; calendar reminders were saved and never shown, and far-off social reminders fired at once (`setTimeout` overflows past 24.8 days); focus and break timers ended silently; the service worker could cache an error page or HTML under an asset's name; running the budget check-up twice doubled income and categories; skip-token text described a choice that does not exist; overnight, multi-day, early, late and overlapping events were hidden or misplaced.
- **Also fixed in the same run:** routine step ticks never expired; money was summed without rounding to cents; the daily view dropped an event once it began and formatted the budget as US dollars; a long title squeezed the task checkbox; Settings motion choices were cut off on a phone; reminders left after five minutes and repeated when storage refused to record them (review finding); setup steps opened part-way down; a damaged saved value blanked the app; past events and finished tasks piled up (now behind a Show button, a default-view change). Later the same day: the daily view had no catalogue keys at all (parity check compares the two catalogues, so a key in neither passed; `src/i18n/usedKeys.test.ts` now catches it); dates followed the browser's language; Today hid yesterday's unfinished tasks; the budget opened on the last-created month (now this month, with copy-from-last-month); Undo raised from 4.5 s to 10 s. Reviewing those changes found that a just-ticked task blinked out of Upcoming/Backlog (the list kept its old timestamp until reload, which waited on read-aloud); every screen also shared one browser-tab title. Long-text stress at 320px found the daily view and budget rows overflowing or stacking letters; the Gamification switch did not stop the full-screen celebration (another saved setting nothing acted on).
- **Checked, no change needed:** Worker auth, input limits and response headers on the live site; keyboard focus rings on every screen.
- **Data-filled screens (same run):** the accessibility test only saw empty screens. With tasks and events in them, axe found finished tasks faded to 2.6:1, other months' days to 2.4:1, and dark-theme event details to 3.3:1. Fixed by colouring muted text instead of fading it; `accessibility.spec.ts` now seeds data in all three theme combinations. Also seen: `ArtifactNotice`'s focus test failed once in a full unit run and passed alone and on the next full run.
- **Two real devices against a local Worker (same run):** sync, offline edits and account switching behaved. After a same-record conflict the app said an earlier version was kept, but nothing could show it. Settings now lists those versions with a Discard button. The server stamps its own receipt time, so between two offline edits the one that reaches the server first can win even if it was made earlier; the loser is now readable.
- **Two devices, one month:** starting the same budget month on two devices before syncing left two budgets, two identical month buttons and one device's income hidden. The month now has one button and a user-triggered Combine (nothing is merged automatically).
- **Worst find of the run (same harness):** a synced device with full storage swallowed the failed write, noted the row as stored, and after the next load read the missing row as a deletion, removing it from the account and every device. The shim's `// quota exceeded – silently continue` was the root. Guard: `storageFull.test.ts` (real shim, bridge and engine), and a notice when a save does not fit. Retrospective: a swallowed write error is a data-loss bug wherever something else remembers what was written.
- **Same class:** removing or damaging only the local database while sync's notes survived deleted up to four rows from the account (the mass-loss guard starts at five). A missing or unreadable database is now always treated as lost, so rows are fetched again.
- **Left open and restore:** restoring a file on a synced device removes newer rows from the account too (undo brings them back, checked on two devices), so the confirmation now says so. A page held across New Year in a real browser showed the week grid keeping yesterday as today; the grid and month view now read a one-minute clock.
- **Trade-offs:** reminders show only while Gylio is open (web push needs a server sender and a subscription store, not built); a multi-day event is cut off after 62 days of blocks; the week grid starts earlier or ends later only when an event needs it.
- **Retrospective:** the existing tests covered saving settings, not their effect, so reminders that never fired passed for months. Preemption note added to INDEX.
- **Not covered:** recurring tasks have logic but no way to create one (left alone, needs a product decision). The signed-in production app and a second account were not exercised.

### STEP-ROUND-2026-12-25 · First scheduled round (every 6 hours): baseline, fuzz, Spanish, time zones, budget arithmetic

- **State:** main at `7754b2d`; lint, typecheck, 2,012 tests and build green.
- **Probes (Chromium 390x844, fresh profile, `vite preview`):** seeded random clicking (seeds 1-3, ~200 clicks, junk text, 5,000-character strings, markup, emoji): no page error, no sideways scroll, no error text. Spanish (es-PE) in Lima and UTC+14: page language and title right, no English words left on any tab. Task add, calendar suggestions and budget screens render. Budget: 0.1 + 0.2 income shows 0.30; -50 and 1e21 are not added.
- **The 404:** `/favicon.ico` requested by Chromium on a full navigation to `/gylio/privacy`; `index.html` declares `/favicon.svg`, which serves. Classified as a browser probe, not an app defect; not fixed. If it shows up in production logs, add a `favicon.ico`.
- **Finding to check next round:** the "Added to Today" confirmation stays visible after switching tabs. Not verified whether this is a timer that had not yet expired in the script or a lasting notice.
- **Not covered:** signed-in app, sync, desktop width, keyboard-only and screen reader, calendar event with end before start (the script did not reach the form), recurring tasks.
- **Predictions:** see `PREDICTIONS.md` (the fuzz console-error prediction was wrong because of this favicon request).

### STEP-ROUND-2026-12-25b · Scheduled run 06:56 UTC: two devices against the real Worker, estimator audit notes

- **Pulled main `4597e18`:** lint, typecheck, 2,043 app tests and build green; Worker suite 173 tests green.
- **Two devices, real Worker code in workerd with D1 (`worker/test/syncClient.test.ts`):** 15 new scripts (5 random edit sequences by 3 devices, each with devices online all along, synced in order, synced in reverse). Nothing pending or refused at the end in any of them, and the newest edit of every record is on the Worker or in a device's kept list. With the kept lists ignored 12 of 15 fail, so the check can fail.
- **Finding (design property, not a bug):** the order of arrival chooses the winner. Two devices that each edit the same record offline: whichever reaches the Worker first wins, whatever the edit times (reproduced: "early" wins when its device syncs first, "late" wins when its device does). The loser is kept and shown in Settings, so nothing is lost, but a person can find their later edit demoted to "an earlier version". A first draft of this test asserted that outcomes must match across orders; that property does not hold, and I replaced it with the loss check above instead of restating the rule. Product options for Pablo: (a) leave it, (b) order by the device's edit time (needs clock-skew handling), (c) show a clear "keep this version" choice when it happens. Not changed.
- **Browser:** fuzz seeds 5-7 clean (seed 6 first hit a script error from a mid-query navigation; script fixed). Calendar refuses an end before the start ("End time must be after the start time."). The "Added to Today" notice disappears by itself after a few seconds, so it does not linger across tabs for long. No horizontal scroll at 1280 px. Accuracy line renders correctly on the main build.
- **Estimator audit (from the owner's clarification that pose detection was only an example):** see `ESTIMATORS.md`. Backtest and A/A tests merged (PR 196); device-only suggestion log, stacking-buffer fix and Settings accuracy line merged (PRs 197, 198). Two defects found while building them: the estimate box offered another 25% on top of an accepted suggestion, and an accepted suggestion replaced the person's typed estimate in later calibration. The log is kept out of the account snapshot and the data download because both use the same whole-storage snapshot.
- **Review lessons:** a first version of the QA scripts printed and exited 0; a script's exit code is the contract. A first version of the log would have been uploaded by the account sync because that sync takes every storage key not on a deny list; a new local-only key must be added to that list.
- **Not covered:** the signed-in browser UI against a local Worker (the engine and Worker are covered, the Clerk sign-in is not); desktop keyboard-only; screen reader.

### STEP-SYNC-EDIT-TIME-2026-12-25 · Conflicts compare edit time with edit time

- **Root cause of the arrival-order finding:** `decide()` compared this device's edit time (`localUpdatedAt`, device clock) with the Worker's `updatedAt`, which is when the Worker received the record. A device that had been offline for hours therefore always looked older than any edit that reached the Worker before it, however old that edit was. Apples against oranges, not a deliberate rule.
- **Pattern (researched):** version numbers for detection (already used: `baseVersion`, optimistic concurrency) plus last-write-wins by timestamp for resolution is the standard for record-level sync; the weakness is client clocks, which PowerSync's conflict-resolution guide names as the main risk and answers with server-assigned values or sequence numbers for critical data; local-first guidance (Kleppmann et al.) goes further to CRDTs or hybrid logical clocks, which cost far more than this app's single-owner, mostly single-device data needs. Field-level merge (a timestamp per field) would avoid false conflicts when two devices edit different fields; not built.
- **Change:** the Worker stores `editedAt` (migration 0008, nullable; null reads as `updatedAt`) from the device's reported edit time, clamped to never exceed the arrival time and falling back to "now" for anything unreadable or absent; `updatedAt` stays the arrival time for retention. Records carry `editedAt`; the app compares `localUpdatedAt` with `editedAt ?? updatedAt`. Old apps and old Workers fall back to the previous behavior, so the migration, the Worker and the app can go out in any order.
- **Evidence:** the reproducer (two offline edits of one record, each arrival order, an hour offline) failed on the old code in one order and passes in both; the 15 three-device scripts now also require the newest edit to be the one on the Worker (13 of 32 Worker-client tests fail with the old comparison put back); the future-clock clamp fails if removed.
- **Residual risk:** a device whose clock runs slow still loses to an edit made earlier by a device with a correct clock (the loser is kept and listed in Settings). A fast clock cannot win from the future: edit times are capped at arrival. Same-record edits to different fields still conflict as a whole record.
- **Owner step:** the redeploy applies migration 0008 before the new Worker goes out; either order is safe.

### STEP-ROUND-2026-12-25-B · Full user walk-through: every flow, keyboard, small screens (PR 200)

- **Lenses:** where focus goes after each press; what each field accepts; every saved amount against whether it can be changed; 320px with large text; native controls in the dark theme.
- **Root causes, each with a guard:**
  - Inline views swap their own controls (edit, delete, convert, next) and nothing said where focus should go: found on five screens. Guard: `useFocusRescue` on the app shell (nearest surviving part of the page, never another button), editors use `useFocusOnMount` and return to their Edit button, `ConfirmDelete` starts on Cancel; `e2e/keyboard-and-reflow.spec.ts`.
  - `index.html` pinned `color-scheme: light`, so every control without its own colours stayed white on dark. Guard: `ThemeContext.scheme.test.tsx`.
  - `overflow-wrap: anywhere` on the card, meant for long typed titles, was inherited by labels and let flex rows squeeze them to a few letters. Guard: a base rule for the app's own words, and the e2e spec above (it caught one more in Spanish on its first run).
  - A category name and its type sat side by side with a margin and no space, so to the browser they were one long word; Chromium broke it after the name, Firefox inside it ("Transporte", "Entertainment"). Guard: the same e2e spec in Firefox, which now lists every screen instead of stopping at the first.
  - Fields checked for "not empty" only (the budget month took "banana"). Guard: format check where the month is used to create a record, not only where it is typed.
  - Characterization tests pinned what screens showed, not what could be done next (amounts could only be deleted).
- **Checked:** keyboard crawl of every tab (240 presses, 320px, es-PE, Pro screens opened by a temporary local build): no lost focus, error or sideways scroll; axe in three themes: clean.
- **Left for the owner:** quick-start amounts ignore income; two motion controls; Convert books the current minute; the privacy policy does not mention the short-lived hash kept after account deletion.
- **Not covered:** two-account tests on production, a real screen reader, account deletion on a throwaway account.

### STEP-ROUND-2026-12-25-C · The four owner decisions left by the walk-through

- **Quick-start amounts:** they follow the month's income in the same proportions as before and add up to it exactly, rounded to tens (whole units under 1,000, cents under 100), with the rounding remainder in Savings. With no income entered, the example amounts stay (1,850 in total). Rejected: rewriting the proportions to the 35% housing and 20% savings guides, because the request was to scale the amounts, and the proportions are a separate decision.
- **Motion:** one list in Settings (same as my device, all, less, none) instead of a list and an "Allow animations" switch that could disagree. The two stored fields keep their shape, so synced devices on an older release read them as before. Someone who had animations off sees "No motion" and nothing starts moving. Choosing to reduce motion in onboarding now gives "Less motion", which keeps gentle fades; it used to switch every transition off.
- **Convert to event:** books the first free time between 8:00 and 20:00, from the open day on and never in the past, and a message says when. It used the current minute, on top of whatever was there. The suggested focus windows use the same rule, because they offered 8:00 in the afternoon too. Rejected: opening the event form first, which adds a step to a one-tap action.
- **Privacy page:** says that a hash of the sign-in identifier and the deleted account's internal number are kept for about a day. `legalDocs.test.ts` ties the sentence to the Worker's block time and daily cleanup.
- **Guards:** `starterPlan.test.ts` (exact totals over twelve incomes), `convertSlot.test.ts` (busy, late, past and daylight-saving days), `useAccessibility.motion.test.tsx`, and the changed browser specs.
