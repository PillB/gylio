# Service level objectives

Written 2026-12-07, after the first live week. The method is Google's SRE book: choose an indicator people feel, set a target they would not notice missing, spend the gap deliberately.

| # | Indicator (SLI) | Objective (SLO) | Measured by | Window |
|---|---|---|---|---|
| 1 | Availability: the scheduled synthetic check passes (page, health, private route refuses, manifest) | 99.5% of checks | `.github/workflows/synthetic-monitor.yml`, read with `node scripts/slo-report.mjs` | 30 days rolling |
| 2 | Health latency: `/api/v1/health` answers within 1,500 ms | 99% of checks | same run (the latency budget is one of its checks) | 30 days rolling |
| 3 | Real-user speed: Largest Contentful Paint at the 75th percentile | 2,500 ms or less (Google's "good") | `web_vital` events, Admin → Analytics → Speed and errors | 28 days |
| 4 | Real-user speed: Interaction to Next Paint at the 75th percentile | 200 ms or less | same | 28 days |
| 5 | Stability: sessions with no uncaught error | 99% | `client_error` events, same panel | 28 days |

**Measured cadence, which is not the written one.** The workflow asks for a check every 30 minutes, but GitHub delays and drops scheduled runs on repositories like this one: in the first week it ran about three times a day (13 runs in 7 days), not 48. At that rate one failed check is 7% of a week, so objective 1 is **provisional**: it cannot be judged to 99.5% until there are about 200 checks in the window. Two ways to fix it, both needing the owner: a Cloudflare Worker cron trigger that probes from inside Cloudflare (free, frequent, but same network as the site, so blind to DNS and edge faults), or a hosted probe from a second network.

**Error budget.** At the written cadence, 99.5% over 30 days is 1,440 checks and 7 failed checks (about 3.5 hours) spend the whole budget. `slo-report.mjs` prints the share spent and the burn rate; a burn rate above 1 means the objective will be missed at the current pace. With the measured cadence, read that figure as a coarse signal, not a verdict.

**When the budget is spent.** Stop feature merges that touch the Worker or the build until a postmortem entry is in `docs/wiki/LEDGER.md` and the cause has a guard (AGENTS.md "Repeated issues become gates").

**Why these numbers, and what they are not.**
- 99.5% (about 3.6 hours a month) is a deliberate fit for one owner and no pager; 99.9% would need an on-call rotation that does not exist. If paying customers rely on Gylio for something time-critical, revisit.
- The check runs from GitHub's network. It misses outages shorter than the gap between checks and cannot see problems specific to a region or a device. Real-user figures (rows 3 to 5) cover what it cannot, but only for people whose browser sent them.
- GitHub keeps scheduled runs for about 90 days and the script reads the latest 100 (about a month at the measured cadence, a little over two days at the written one). Keeping the history somewhere durable is not built.
- Rows 3 to 5 have no data until the telemetry shipped with this document has run on real devices. The thresholds are Google's published ones, not derived from Gylio's own users.
