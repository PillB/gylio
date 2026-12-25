# Round protocol (runs at least every 6 hours)

Each round is one pass of: **predict → baseline → break it → fix → score the predictions → log**.

1. **Predict first.** Before running anything, append to `PREDICTIONS.md` a row per claim ("baseline green", "N fuzz seeds clean", "fix X holds on re-test") with a probability (0.1 to 0.9), written before the result is known.
2. **Baseline:** `npm run lint`, `typecheck`, `test`, `build`. Re-run only what failed.
3. **Break it:** `scripts/qa/fuzz.cjs` with seeds not used before (record them), plus one hand-picked flow through a lens not used in earlier rounds (see LEDGER). Fresh browser profile, never a real account.
4. **Fix** each real finding with a test that fails first and passes after; `npm run lint` complexity ceiling holds. One PR per round on a `claude/` branch.
5. **Score:** fill the Outcome column, then compute Brier score for the round and the running calibration (see PREDICTIONS.md). Stated probabilities that are too confident are the finding, not an embarrassment.
6. **Retrospect:** one LEDGER entry: what was found, what the predictions got wrong, what to change in this protocol.
7. **Estimator audit:** every round re-reads `ESTIMATORS.md`, runs its backtests, and adds any new estimator, score, suggestion or experiment to the table with its status. Tune a constant only when real logged data supports it; never tune against the simulator.
8. **Re-test over time:** a fix from an earlier round is re-checked in the next round that falls at a different time of day (the 6-hour cadence gives four hours of day), since time, date and cache bugs only show then.

## Scope notes (read this)
- Gylio has **no pose detection or trained model**, but it does estimate, score and suggest (see `ESTIMATORS.md`). Predictions here are about the app's own results; the estimators' predicted vs actual values are tracked per estimator in that file. The suggestion log is on the person's device only, so rounds see only their own test sessions, never real use; real accuracy is the one-line note in Settings.
- Seeds used: 1-7 (rounds 2026-12-25 and 06:56 UTC). Probes exit nonzero with expected/actual output on failure (`scripts/qa/lib.cjs`); each was checked with a deliberately wrong expectation.
- The fuzz catches crashes, console errors, failed requests, error text and sideways scroll. It does not judge usability; that needs a person or a report like `ux/ux-report-2026-12-20.md`.

## Six passes on the process (2026-12-25)
These are design iterations reasoned from the first round, not six executed rounds; each is marked with whether it has been exercised.

| Pass | Weakness found in the previous draft | Change | Exercised? |
|---|---|---|---|
| 1 | Random clicks only find crashes, not wrong results | Every round also runs one purposeful flow with an independent expected value (`budget-rounding.cjs`: 0.1 + 0.2 must show 0.30) | yes |
| 2 | Predictions written after seeing results would be worthless | Predict first, in a file committed before the run; mean Brier only counts rows with a prior timestamp in git | partly (round 1 predicted before running) |
| 3 | One language and one time zone hide the bugs this app has had before (UTC day keys, New Year) | `spanish-timezones.cjs` runs es-PE in Lima and UTC+14 and flags English words left on every tab | yes (clean) |
| 4 | A console 404 was unexplained for a whole round | Any console error must be traced to a URL in the same round (context-level response listener) | yes (see below) |
| 5 | Fixes could pass at one hour and fail at another | Re-check the previous round's fixes at a different hour; bugs involving time, cache or storage need it | not yet (needs round 2) |
| 6 | Reports could drift into self-congratulation | A round with no finding states which lenses were not covered; mean Brier over fewer than 20 predictions is called uninformative | yes |

## What this protocol still cannot do
- Signed-in flows (Clerk) and real sync need test credentials and a local Worker; round 1 covered only the signed-out local app. The two-device sync harness from the 2026-12-24 round exists in the ledger and should be rerun on a schedule.
- No screen-reader pass and no real-device phone pass.
- Not DeepMind- or Google-scale validation: there is no model, so no held-out set, ablations or calibration curves to show. The comparable bar for this app is mutation testing (`stryker.config.json` exists), property tests and the field monitor.
