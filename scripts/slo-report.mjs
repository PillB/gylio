/**
 * Availability report from the synthetic monitor's own history: the SLI is "a scheduled check passed", the SLO is in
 * docs/SLO.md. Prints the error budget spent and the burn rate for 7 and 30 days.
 *
 * Usage: node scripts/slo-report.mjs [owner/repo]     (needs the gh CLI signed in)
 */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const TARGET = 0.995;
const DAY = 86_400_000;

/** Runs are { created_at, conclusion }. Cancelled and unfinished runs say nothing about the site, so they are left out. */
export function computeSlo(runs, now, days, target = TARGET) {
  const since = now - days * DAY;
  const counted = runs.filter((r) => Date.parse(r.created_at) >= since && (r.conclusion === 'success' || r.conclusion === 'failure'));
  const failed = counted.filter((r) => r.conclusion === 'failure').length;
  const total = counted.length;
  if (!total) return { days, total, failed, availability: null, budgetSpent: null, burnRate: null, status: 'no data' };
  const availability = (total - failed) / total;
  const burnRate = (1 - availability) / (1 - target);
  // Burn rate 1 spends the budget exactly over the window; above 1 the SLO will be missed at this pace.
  return { days, total, failed, availability, budgetSpent: burnRate, burnRate, status: burnRate > 1 ? 'SLO at risk' : 'within budget' };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const repo = process.argv[2] ?? 'PillB/gylio';
  const out = execFileSync('gh', ['api', `repos/${repo}/actions/workflows/synthetic-monitor.yml/runs?per_page=100&event=schedule`, '--jq', '.workflow_runs'], { encoding: 'utf8' });
  const runs = JSON.parse(out);
  for (const days of [7, 30]) {
    const r = computeSlo(runs, Date.now(), days);
    const pct = r.availability === null ? 'n/a' : `${(r.availability * 100).toFixed(2)}%`;
    console.log(`${String(days).padStart(2)} days: ${pct} available (${r.total - r.failed}/${r.total} checks), error budget ${r.budgetSpent === null ? 'n/a' : `${(r.budgetSpent * 100).toFixed(0)}% spent`}, ${r.status}`);
  }
  console.log(`Target ${(TARGET * 100).toFixed(1)}%. Reads the latest 100 scheduled runs; GitHub runs them far less often than the 30 minutes asked for, so see docs/SLO.md before trusting a figure.`);
}
