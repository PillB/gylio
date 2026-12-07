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
