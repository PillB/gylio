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
