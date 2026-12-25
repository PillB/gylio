# Predictions vs reality

Probability is that the claim comes true. Outcome 1 = true, 0 = false. Brier = (p − outcome)²; always guessing 0.5 scores 0.25, lower is better.

| Round | Claim | p | Outcome | Brier |
|---|---|---|---|---|
| 2026-12-25 | Baseline (lint, typecheck, tests, build) green on main | 0.85 | 1 | 0.0225 |
| 2026-12-25 | Seeds 1-3 fuzz finds no console error from app code | 0.6 | 0 (one 404 on all seeds) | 0.36 |
| 2026-12-25 | Seeds 1-3 fuzz finds no sideways scroll or error text | 0.7 | 1 | 0.09 |
| 2026-12-26 (next, due) | Seeds 4-6 find at least one new problem | 0.3 | | |

Round 2026-12-25 mean Brier: 0.157 (3 claims; too few to say anything about calibration, keep appending).
Resolved: the 404 is Chromium's `/favicon.ico` request on a legal-page navigation (my guess of `/api` was wrong). The error-free-fuzz prediction was therefore wrong only because of a headless-browser artefact; the fuzz script should ignore `/favicon.ico`.
