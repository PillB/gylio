# Round protocol (runs at least every 6 hours)

Each round is one pass of: **predict → baseline → break it → fix → score the predictions → log**.

1. **Predict first.** Before running anything, append to `PREDICTIONS.md` a row per claim ("baseline green", "N fuzz seeds clean", "fix X holds on re-test") with a probability (0.1 to 0.9), written before the result is known.
2. **Baseline:** `npm run lint`, `typecheck`, `test`, `build`. Re-run only what failed.
3. **Break it:** `scripts/qa/fuzz.cjs` with seeds not used before (record them), plus one hand-picked flow through a lens not used in earlier rounds (see LEDGER). Fresh browser profile, never a real account.
4. **Fix** each real finding with a test that fails first and passes after; `npm run lint` complexity ceiling holds. One PR per round on a `claude/` branch.
5. **Score:** fill the Outcome column, then compute Brier score for the round and the running calibration (see PREDICTIONS.md). Stated probabilities that are too confident are the finding, not an embarrassment.
6. **Retrospect:** one LEDGER entry: what was found, what the predictions got wrong, what to change in this protocol.
7. **Re-test over time:** a fix from an earlier round is re-checked in the next round that falls at a different time of day (the 6-hour cadence gives four hours of day), since time, date and cache bugs only show then.

## Scope notes (read this)
- Gylio has **no pose detection or trained model** (searched `src`, `worker`, `package.json`). Predictions here are about the app's own results (tests, fuzz, fixes). If an estimator or suggestion is added later (for example task-duration or budget suggestions), log its predicted vs actual values here the same way.
- Seeds used: 1, 2, 3 (round 2026-12-25).
- The fuzz catches crashes, console errors, failed requests, error text and sideways scroll. It does not judge usability; that needs a person or a report like `ux/ux-report-2026-12-20.md`.
