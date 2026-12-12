# World-class bar review, 2026-12-01

Question asked: what would the leads of DeepMind, deeplearning.ai and Tesla/SpaceX demand in validation, visualization and reporting, and has Gylio met it? The standard here is "how those organisations run quality", translated to a small offline-first PWA, not a copy of their budgets. Published sources only: Google's SRE book (SLOs, error budgets), Kohavi et al. *Trustworthy Online Controlled Experiments* (SRM, power), Ng's *Machine Learning Yearning* and MLOps work (error analysis, data-centric checks), DeepMind's evaluation practice of held-out, regression-tracked benchmarks, and SpaceX-style "test as you fly": verify the thing that actually runs.

Scores: 0 absent, 1 token, 2 partial, 3 solid, 4 best-in-class for the size. "After" is the state once PR for this thread merges.

| # | Dimension | Bar | Evidence in repo | Before | After | Gap closed here? |
|---|---|---|---|---|---|---|
| 1 | Unit and integration tests | Every behaviour has a test that can fail | 190+ Vitest files, worker tests in the Workers runtime, AGENTS.md bans tautologies | 3 | 3 | no |
| 2 | Property-based testing | Invariants checked over generated inputs | none | 0 | 2 | yes: dates, analytics validator, experiments |
| 3 | Mutation testing | Tests proven able to fail on injected bugs | none (manual revert only) | 0 | 1 | partly: mutations run by hand on new tests; Stryker not adopted |
| 4 | Contract tests | Client/Worker schemas pinned from both sides | `syncClient.test.ts`, `separation.test.ts` | 2 | 2 | no |
| 5 | End-to-end and cross-browser | Real browsers, every flow | 29 Playwright specs, Chromium + Firefox + WebKit in CI | 3 | 3 | no |
| 6 | Visual regression | Pixel/screenshot baselines gate PRs | screenshots uploaded as evidence only; no `toHaveScreenshot` | 1 | 1 | no |
| 7 | Accessibility | Automated axe plus manual AT passes | axe-core spec, WCAG 2.2 AA rules; no screen-reader run recorded | 3 | 3 | no |
| 8 | Performance budgets | Budget in CI, field Core Web Vitals | bundle-size gate only; no Lighthouse CI, no web-vitals field data | 2 | 2 | no |
| 9 | Observability | Structured logs, errors, traces | Workers observability flag on; no client error reporting | 1 | 1 | no |
| 10 | SLOs and error budgets | Written SLI, target, alert, budget | none | 0 | 1 | partly: SLI check and latency budget exist; no target document or budget burn tracking |
| 11 | Synthetic monitoring | Prod probed from outside, alerting | none | 0 | 2 | yes: `synthetic-monitor.yml` every 30 min (activates on merge) |
| 12 | Real-user monitoring | Field vitals and error rate | analytics events exist; no vitals/errors | 1 | 1 | no |
| 13 | Live prod verification | Every release verified on the real URL | not possible this round: redeploy waits on the Cloudflare token, and `gylio.app` did not resolve from the cloud sandbox or load in the browser pane | 0 | 0 | blocked, see below |
| 14 | Experiment rigor | Pre-registration, power, SRM, one look | deterministic assignment, exposure logging; `AB_TESTING.md` was referenced but missing; no power or SRM code | 1 | 3 | yes: power calc, SRM check, protocol doc |
| 15 | Evidence-backed behaviour science | Each mechanic cites a source and a strength label | `research-manual.md` with STANDARD/EVIDENCE/FRAMEWORK/HEURISTIC/PREFERENCE labels | 3 | 3 | no |
| 16 | Security and threat model | STRIDE-style model, red team, dependency gates | red-team pass (PR 147 era), `npm audit` budget, CSP, owner-scoped queries; no written threat model | 3 | 3 | no |
| 17 | Eval dashboards and reporting | One place showing health, trends, experiment results | `/api/admin/analytics`, wiki, ledger; no trend dashboard, no experiment readout | 2 | 2 | no |
| 18 | Drift and robustness | Environment shifts simulated | time-zone matrix, storage-refused, offline, three engines | 4 | 4 | no |
| 19 | Process memory | Wiki, ledger, repeated-issue gates, retrospectives | present and followed | 4 | 4 | no |

**Honest summary.** Engineering discipline (tests, drift, process, security hygiene) is at or near the bar for a one-person product. The measurement layer is where it falls short: nothing watches production, nothing measures real users, experiments had no statistical guard, and nothing has been verified on the live URL since the red-team fixes. Weighted average moves from about 1.9 to 2.3 with this PR; the remaining distance is mostly items 8, 9, 10, 12, 13.

## Findings from doing the work
- **EXP-1** `experiments.ts` cites `docs/billing/AB_TESTING.md`, which did not exist. Written.
- **EXP-2** FNV-1a assignment is lopsided on sequential ids (14,644 vs 15,356 on a 50/50 split of 30,000, p = 4e-5). Random UUIDs, which the app uses, split correctly across all six experiments (p from 0.14 to 0.97). Not a live bug; pinned by a test and a protocol line so nobody keys an experiment on a counter.
- **TEST-1** My first property test for the analytics validator could not fail when I removed the 100-character cap (checked by mutation). Strengthened with long strings; it now fails on that mutation. Tautology risk found by actually mutating, as AGENTS.md asks.

## Blocked: live verification
`gylio.app` returned `ENOTFOUND` from the cloud sandbox and the browser pane on the owner's computer failed to load `/api/v1/health`. Consistent with the production redeploy waiting on the Cloudflare token. Per the blocked-resource rule I stopped after one attempt per route. When the deploy lands, run `node scripts/smoke-live.mjs` or trigger the *Synthetic monitor* workflow; its first green run is the first live verification.

## Trade-offs taken (stated, not absorbed)
1. **fast-check, not Stryker.** Property tests are cheap and ran in seconds; Stryker on 190 test files would add minutes to CI and a flaky-mutant triage burden. Cost: mutation coverage stays manual until someone budgets for it.
2. **GitHub Actions cron as the synthetic monitor.** Free and in-repo, but runs from one region, can drift by minutes, and only alerts by email to the owner. A paid multi-region probe (Checkly, Better Stack) is what a team would want; rejected for now on cost.
3. **Latency budget of 1,500 ms for health** is a heuristic, not derived from user data. It should be replaced by a p95 target once real traffic exists.
4. **Power calc uses a two-sided pooled z-test**, the textbook baseline. It ignores the multiple-looks correction and the small-sample exact test; fine at the 3,000+ per arm scale it will actually be used for, wrong for tiny pilots.
5. **Not done**: visual regression, Lighthouse CI, web-vitals and client error reporting, SLO document. All valuable; each needs either a baseline-image policy, a third-party service decision or a privacy decision about telemetry, which are the owner's calls.

## Next, in value order
1. Deploy, then confirm the synthetic monitor goes green (item 13).
2. Client error and web-vitals beacon through the existing `/api/analytics/events` path, no new vendor (items 9, 12).
3. `docs/SLO.md`: availability 99.5% monthly on the health SLI, p95 latency, burn-rate rule (item 10).
4. Lighthouse CI against the preview build with budgets (item 8).
5. Playwright `toHaveScreenshot` for the six main screens in one browser (item 6).

---

## Update 2026-12-07: after the deploy (round BAR-2)

Lenses added by the owner: Hormozi (does the business metric move, is the offer measured, is unit economics known), alongside the three above.

**Live verification.** `node scripts/smoke-live.mjs https://gylio.app` passes 6 of 6 (page, security headers, health within budget, private route refuses a visitor, manifest). The scheduled monitor has 13 green runs since 2026-12-01.

**Finding MON-1.** The monitor asks for a run every 30 minutes; GitHub delivered about three a day (13 in a week). Availability can therefore not be judged to 99.5% yet. `docs/SLO.md` marks objective 1 provisional and names the two fixes (a Cloudflare cron probe, or a hosted probe), both owner decisions.

| # | Dimension | 12-01 | 12-07 | What moved |
|---|---|---|---|---|
| 8 | Performance budgets | 2 | 2 | Lighthouse workflow written (Google's thresholds, warn-level) but it does not work yet: two CI runs ended in NO_FCP although the build paints in Playwright. Manual-only until fixed (finding LH-1). No score gain claimed. |
| 9 | Observability | 1 | 2 | Uncaught errors reported as class and file only, capped at 5 per page load. |
| 10 | SLOs and error budgets | 1 | 3 | `docs/SLO.md` with five objectives, budget arithmetic, `scripts/slo-report.mjs`. Capped at 3 by MON-1. |
| 11 | Synthetic monitoring | 2 | 3 | Runs and passes on the live site; cadence caveat above. |
| 12 | Real-user monitoring | 1 | 3 | Core Web Vitals (web-vitals library, loaded after first paint) and errors through the existing analytics path; Admin shows p75, good and poor share, sessions without an error. Verified in headless Chromium: vitals and an error arrived at `/api/analytics/events`, and a message containing an email address did not leave the page. No data from real visitors yet. |
| 13 | Live production verification | 0 | 2 | First live pass. Not 3 or 4: no authenticated end-to-end run on production (sign-up is closed until the data-holder file is set) and no two-account separation check on the live site. |
| 17 | Eval dashboards and reporting | 2 | 3 | Speed and errors panel added to the admin analytics. No experiment readout yet, so not higher. |

Average moves from 2.3 to 2.6.

### Hormozi lens: what the numbers are for
The question is whether Gylio can tell if it is growing a business, not only whether it runs.
- **Have:** the paywall funnel (viewed, trial, checkout, paid), experiment exposure, the routine-limit test, and a financial model in the project files.
- **Missing, in order of value:**
  1. **Activation**: the share of new sessions that complete a first task or routine in the first visit. The events exist (`task_completed`, `routine_created`); the summary does not compute it. Cheap.
  2. **Retention by cohort (D1, D7, D30)**: needs an identifier that survives across sessions. Events carry a per-tab session id on purpose. A random per-device id (the experiments already keep one) would allow it without knowing who anyone is. This is a privacy decision for the owner, so it is not built.
  3. **Unit economics from live data**: conversion by acquisition source and refund rate need a source parameter and Paddle's reports; the model in the spreadsheet is not yet fed by production.
  4. **Experiment readout**: the funnel rows exist, but nothing applies the sample-size and sample-ratio checks to them in the admin view.

### Trade-offs taken this round
1. **web-vitals as a dependency** (about 2 kB gzipped, loaded after the page) rather than hand-written observers: the library encodes Google's edge cases (back/forward cache, prerender, soft navigations). Cost: one more package to keep current.
2. **Errors without messages.** An expert would want the message and stack for debugging; they can contain what a person typed. I chose class and file only. Cost: slower diagnosis; the in-app bug report (which the person sends knowingly) remains the route for detail.
3. **Telemetry only where upload is enabled**, so static previews do not fill a local queue.
4. **A separate `/api/admin/health` endpoint** instead of extending the summary, because the Worker's summary is pinned to be identical to the old server's by a parity test.
5. **Lighthouse is manual-only and unproven.** LH-1: both CI runs failed with NO_FCP; I stopped after the second try and did not guess a third change. Next step is to run it where the page can be watched, or swap to Playwright plus the `lighthouse` module.
6. **Nothing here proves that real visitors have fast pages.** There are no real-user samples yet; the first meaningful read is after a week of traffic.

---

## Update 2026-12-12: round BAR-3, aiming at 4 everywhere

Asked by the owner: reach top marks in each dimension and close each open item. Scored on main after PRs #168 to #171.
A 4 means best in class for a one-person product, with a test or a check that keeps it there.

| # | Dimension | 12-07 | 12-12 | What moved, or what stops a 4 |
|---|---|---|---|---|
| 1 | Unit and integration tests | 3 | 4 | Weekly mutation runs now measure whether the tests can fail (item 3), on top of 1,700+ tests and the tautology ban. |
| 2 | Property-based testing | 2 | 3 | Budget totals, progress and debt payoff join dates, the analytics validator and experiments. The first run found how the payoff simulation reports a plan it gives up on (ledger STEP-BAR-301). Not 4: sync conflict resolution has no generated-input test yet. |
| 3 | Mutation testing | 1 | 3 | First run: 78.7% of 939 mutants detected over sync policy and conflict, the reward ledger, budget, the calendar form and experiments. The weekly run fails below 75. Weakest: debt payoff at 51% (the property tests in #170 aim at it) and experiment analysis at 73%. Not 4: nine modules and none of the Worker, and a 4 needs 85% or more. |
| 4 | Contract tests | 2 | 3 | The app's analytics go through the app's own uploader into the Worker's own validator for every event name; the sync engine already runs against the real Worker. Not 4: the admin API's response shapes are typed on each side but not checked against each other. |
| 5 | End-to-end and cross-browser | 3 | 3 | Now in Playwright's pinned image with step limits (ledger STEP-CI-004). Not 4: no signed-in run against production (item 13). |
| 6 | Visual regression | 1 | 3 | Six screens at two sizes compared with the newest main on every pull request; main proves each screen renders the same twice. Not 4: one browser and English only, and the reference images are in the Actions cache rather than reviewed in git. |
| 7 | Accessibility | 3 | 3 | Unchanged. Not 4: no recorded pass with a real screen reader (VoiceOver, NVDA, TalkBack); that takes a person with the device. |
| 8 | Performance budgets | 2 | 3 | Lighthouse runs again (LH-1) and now fails the build past Google's limits for a good page. Median of three runs: speed 0.99, largest paint 0.65 s, layout shift 0.045, blocking time 0 ms, accessibility 1.00, best practices 1.00. The time limits stay at Google's values rather than at these medians, because three runs on a shared runner vary. Not 4: desktop lab runs only, and no field vitals volume yet (item 12). |
| 9 | Observability | 2 | 3 | An unexpected error now logs one JSON line with the route pattern, method, error class and Cloudflare's request id, which matters now that the per-request log is off (ledger STEP-CF-001). Not 4: no alert; Workers Logs are read by hand. |
| 10 | SLOs and error budgets | 3 | 3 | Capped by MON-1: the 30-minute monitor runs about three times a day. |
| 11 | Synthetic monitoring | 3 | 3 | Same cap. A Cloudflare cron probe would fix the cadence but costs Worker requests from the same daily allowance that ran out on Dec 11; a hosted probe costs money. Owner's decision. |
| 12 | Real-user monitoring | 3 | 3 | Collected, but no real-visitor volume to read yet. |
| 13 | Live production verification | 2 | 2 | Not 3 until a signed-in run on production with two accounts; sign-up is closed until the data holder is named. Owner's step. |
| 14 | Experiment rigor | 3 | 3 | The admin page now applies the protocol to live numbers: split check, planned size, and a Bonferroni-adjusted comparison (ledger STEP-BAR-301). Not 4: the analytics count sessions while a person keeps one variant, so the readout shows the difference without a significance call. A 4 needs counts by assigned person (a per-test pseudonymous id in exposure events, the owner's privacy decision) and a frozen analysis window or a sequential method. |
| 15 | Evidence-backed behaviour science | 3 | 3 | Unchanged. Not 4: no outcome study with real users (the Connection Lab transfer evaluation in issue #125 is the plan). |
| 16 | Security and threat model | 3 | 3 | `docs/THREAT_MODEL.md`: STRIDE over every route, each threat tied to the test that guards it, and a test that fails when a route is added without a row. Not 4: the development tools carry 7 critical and 13 high advisories (vitest 4 through tinypool, mongodb-memory-server and sqlite3 for the old server's tests, cross-spawn). None ships (the shipped graphs: Worker 0, app 1 moderate), but they run in CI with repository access. |
| 17 | Eval dashboards and reporting | 3 | 4 | Experiment readout and activation in the admin analytics; Lighthouse and mutation scores in each job summary. |
| 18 | Drift and robustness | 4 | 4 | Unchanged. |
| 19 | Process memory | 4 | 4 | Unchanged. |

**3.2** average once #170 and #171 merge (2.6 on Dec 7, 1.9 on Dec 1): four dimensions at 4, fourteen at 3, live production verification at 2. Rows 3, 6, 8, 9, 14 and 17 count only after those two merge.

### What stands between each remaining dimension and a 4

| Dimension | What a 4 needs | Whose |
|---|---|---|
| 5, 13 | A signed-in run on production with two accounts | Owner: name the data holder so sign-up and test accounts can open |
| 7 | One screen-reader pass per platform, recorded | Owner, or a tester with the devices |
| 10, 11 | A probe that runs every few minutes | Owner: pay for a hosted probe, or accept the Worker requests of a cron probe |
| 12, 15 | Real visitors, then an outcome study | Traffic first |
| 9 | An alert on errors | Owner: a Cloudflare notification on Worker errors (dashboard setting) |
| 14 | Counts by assigned person, then a frozen window or sequential testing | Owner: allow a per-test pseudonymous id in exposure events; then code |
| 2, 4, 6 | More generated-input tests (sync), admin API shapes checked both ways, a second browser for screenshots | Code; next round |
| 3 | 85% on the same modules, then the Worker's validators in scope | Code; next round |
| 8 | Field vitals at volume, and a phone-profile Lighthouse run | Traffic first; the phone run is code |
| 16 | Vitest 5, and the old server's test databases out of the root lockfile | Code, but it changes installed packages, so it waits on the owner's yes |

### Open GitHub issues

| Issue | State on 2026-12-12 | What closes it |
|---|---|---|
| #120 Pages served the unbuilt app | The preview at pillb.github.io/gylio loads the built app (checked in a browser, 01:42 UTC). GitHub's branch publisher ("pages build and deployment") still runs beside the Pages workflow on every push to main, which is the race #120 describes. | Owner: Settings, Pages, Source: GitHub Actions. Then close #120. |
| #122 Pages live check failed | Same cause as #120; the Pages workflow passed on Dec 11. | Closes with #120. |
| #121 Connection Lab | The MVP shipped in #123 (bilingual scenarios, `e2e/connection-lab.spec.ts`). | Can be closed; phase 2 is #125. |
| #125 Connection Lab phase 2 | Not started: 24 lessons, adaptive practice and a transfer study. A feature project, not a fix. | Owner's priority call. |

### What the four leads would ask for, and the answer today

| Lead | What they would ask for | Met? |
|---|---|---|
| A research lab's evaluation lead (DeepMind) | Held-out checks that catch a regression the authors didn't think of, tracked run over run | Mostly: mutation score weekly, screenshot baselines per main commit, Lighthouse medians per run. Not yet a trend over time; each run reports alone. |
| Andrew Ng (data-centric practice) | Error analysis on real usage: which users fail where, fixed in order of frequency | No: the pipeline exists (errors, vitals, activation, experiment readout), but there are no real visitors to analyse. |
| Elon Musk ("test as you fly") | Verify the thing that runs, on the real system | Partly: every deploy waits for gylio.app to serve the new commit and runs live checks. Missing: a signed-in run on production, blocked on the data holder. |
| Alex Hormozi (value and money) | Measure activation, conversion and payback, and charge | Activation is measured. Charging is not built on the shipping Worker: Paddle checkout, webhooks and entitlements live only in the old Express server (launch book, Oct 27), so Pro cannot be sold on gylio.app today. This is the largest gap that is not a quality score. |

### Research and libraries worth adopting next

- **Sequential testing** (always-valid p-values; Johari et al., 2017) lets the admin readout be read at any time without inflating false positives, which suits low traffic better than one look at a fixed size.
- **CUPED variance reduction** (Deng et al., 2013) uses each visitor's earlier activity to cut the sample an experiment needs, often by a third or more.
- **One schema for both sides of the admin API** (the Worker's existing validators exported as types for the app) closes the gap in row 4 without a new tool.
- Already adopted this round: Stryker (mutation), fast-check (generated inputs), Playwright screenshot comparison, Lighthouse CI medians, web-vitals.

### From the owner's launch book (Oct 27), still open

- Payments on the shipping Worker (above), and the reminder email before a trial ends (in-app only today).
- Peru paperwork before any income: RUC, the ANPD database registration, and the Libro de Reclamaciones link. These are the owner's steps.
- The book's PostHog step is replaced: experiment results now come from the app's own analytics and the admin readout.
