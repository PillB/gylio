# A/B testing protocol

`src/features/experiments/experiments.ts` has always pointed here; the file did not exist until the 2026-12-01 bar review.

1. **Pre-register** before exposing anyone: hypothesis, primary metric, guardrails (D7/D30 retention, refunds), minimum detectable effect, and the stop date.
2. **Size it**: `sampleSizePerArm({ baseline, minimumDetectableEffect })` in `src/features/experiments/analysis.ts` (two-sided, alpha 0.05, power 0.8 unless stated). Example: 10% to 12% needs 3,841 per variant. If the traffic cannot reach it in a reasonable time, do not run the test as a decision test; ship the better-evidenced variant and say so.
3. **Check health first**: `sampleRatioMismatch(countsPerVariant, weights)`. `mismatch: true` (p < 0.001) means assignment or exposure logging is broken; read no result until it is fixed.
4. **Read once**, at the planned size. No stopping on a peek; a sequential method (e.g. mSPRT) is the route if early stopping is ever required.
5. **Report** effect with interval, not only a p-value, and every guardrail, including the ones that moved the wrong way.
6. **Ids**: assignment hashes with FNV-1a, which is lopsided on sequential ids. Keep unit ids random (UUIDs, Clerk subjects).
