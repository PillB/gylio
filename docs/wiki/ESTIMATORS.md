# Everything in Gylio that estimates, scores, suggests or measures

Gylio has no trained model and no pose detection. It has the rule-based and statistical pieces below. "Checked" means there is a test that compares the output with a known truth (published value or a simulated population with a known answer); "unchecked" means only a unit test of the arithmetic. Real-world accuracy needs the app's own logged data, which is not collected centrally, so none of these has been validated on real users.

| Piece | Method | What would show it is right | Status (2026-12-25) |
|---|---|---|---|
| Time estimate suggestion (`planning/calibrateEstimate.ts`) | Median of the user's own actual/estimate ratios, clamped 1 to 3, fixed 1.25 buffer under 5 tasks (outside view, Kahneman and Lovallo 2003) | Coverage and error against actual minutes | Checked on simulated planning-fallacy data (`calibrateEstimate.backtest.test.ts`): beats raw estimate and fixed buffer; covers about half of tasks because it is a median. Not checked on real tasks. |
| Day plan capacity (`planning/planDay.ts`) | Fixed focused minutes per energy level (45/120/240/360) and 25% buffer | Share of planned days finished | Unchecked: the code says "product assumption, tune from data". No data to tune from, so not changed. |
| A/B assignment (`experiments/experiments.ts`, `planning/experiment.ts`) | FNV-1a hash into arms (the second adds a finalizer) | Uniform arms, independent across experiments | Checked (`aaTest.test.ts`, 60,000 random ids, all 6 experiments plus plan-day). Duplicated hash code in two files is a maintenance risk, not a defect. |
| Sample-size and sample-ratio check (`experiments/analysis.ts`) | Two-proportion z; chi-square at p < 0.001 | Published values; false-alarm rate | Checked: 3,841 per arm for 10% to 12%; chi-square tail matches table values; A/A false-alarm rate under 0.6% over 6,000 simulated tests. |
| Experiment readout (`experiments/readout.ts`) | Revenue per viewer with guardrails | Needs real exposure data | Unchecked; no traffic yet. |
| Budget check-up (`budget/components/FinancialDiagnostic.tsx`) | Rules of thumb: housing above 35% or 50% of take-home, savings rate 10% and 20%, dining out above 10%, subscriptions above 5%, fixed costs above 60% | Fit to the user's country and income | Unchecked and United States-centric (the 50/30/20 and 28/36 style rules). Not tuned: no evidence for Peruvian households in the repo. Trade-off: the thresholds are shown as guidance, not as scores. |
| Calendar focus windows (`calendar/utils/scheduleSuggestions.ts`) | Greedy placement of unscheduled tasks into free blocks | Does the window avoid events; do people accept it | Arithmetic tested; acceptance rate not logged. |
| XP level progress (`rewards/xpProgress.ts`) and reward points | 100 points per level; user-set reward costs | Not an estimate | Arithmetic only. |
| Analytics events (`worker` analytics, `admin/AnalyticsTab.tsx`) | Event counts | Counts match emitted events | Contract-tested (`adminContract`); not compared with an independent count. |

## To make "predictions vs reality" real for the user-facing estimates
1. Log (locally, never centrally without consent) each task's estimate, the suggestion shown, whether it was accepted, and the actual minutes. The data already exists for estimate and actual (`trackedTime`); the suggestion shown and the choice made are not stored.
2. The log is on the person's device only, so the recurring rounds see only their own test sessions, never real use. Real accuracy is shown to the person as one line in Settings (separate pull request); the round compares that line's method with this backtest. Without the log the calibration table cannot exist.
3. Only then consider a higher quantile (for deadlines) or per-size ratios; tuning on simulated data would be fitting the simulator.
