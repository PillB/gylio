# Predictions vs reality

Probability is that the claim comes true. Outcome 1 = true, 0 = false. Brier = (p − outcome)²; always guessing 0.5 scores 0.25, lower is better.

| Round | Claim | p | Outcome | Brier |
|---|---|---|---|---|
| 2026-12-25 | Baseline (lint, typecheck, tests, build) green on main | 0.85 | 1 | 0.0225 |
| 2026-12-25 | Seeds 1-3 fuzz finds no console error from app code | 0.6 | 0 (one 404 on all seeds) | 0.36 |
| 2026-12-25 | Seeds 1-3 fuzz finds no sideways scroll or error text | 0.7 | 1 | 0.09 |
| 2026-12-25 (06:56 UTC run) | Seeds 5-7 fuzz clean after ignoring favicon | 0.75 | 1 (seed 6 first failed on a script error, a navigation mid-query; fixed in the script, app clean) | 0.0625 |
| 2026-12-25 (06:56 UTC run) | Baseline green on main 4597e18 | 0.9 | 1 | 0.01 |
| 2026-12-25 (06:56 UTC run) | The two-device sync probe finds at least one defect | 0.3 | 1 (not a bug: arrival order picks the winner, nothing lost; see ledger) | 0.49 |
| 2026-12-25 (06:56 UTC run) | The Settings accuracy line is hidden below 10 tasks and correct at 10 in the built app | 0.85 | 1 (correct at 10 in the built app; hidden below 10 by unit test only) | 0.0225 |
| 2026-12-25 (06:56 UTC run) | Calendar refuses an event whose end is before its start, and the "Added to Today" notice goes away by itself | 0.85 | 1 | 0.0225 |
| 2026-12-25 (next run, due ~13:00 UTC) | Seeds 8-10 find an app defect | 0.15 | | |
| 2026-12-25 (next run, due ~13:00 UTC) | Simulated 3-device sync keeps the newest edit held or kept in 15 new scripts | 0.9 | | |

Round 2026-12-25 mean Brier: 0.157 (3 claims; too few to say anything about calibration, keep appending).
Resolved: the 404 is Chromium's `/favicon.ico` request on a legal-page navigation (my guess of `/api` was wrong). The error-free-fuzz prediction was therefore wrong only because of a headless-browser artefact; the fuzz script should ignore `/favicon.ico`.

Running mean Brier over the 8 resolved rows above: 1.08 / 8 = 0.135 (always guessing 0.5 would score 0.25). Eight claims is too few for a calibration curve. The two estimator claims (backtest, A/A) were written down after the results were known, so they are not counted. Note the sync claim: a surprise that was really a design property, scored as a hit for the claim.
