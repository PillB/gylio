// Asks GitHub whether every CI check on one commit finished green. Used by redeploy.sh before it installs or deploys.
// Usage: node ci-status.mjs <api-base> <owner/repo> <commit>
// Prints one line. Exit 0: all checks completed with success, skipped or neutral. Exit 1: anything else, said plainly.
// The repository is public, so no token is needed (GitHub allows 60 such requests an hour per address; this uses two).
//
// Scheduled and hand-started workflows (the synthetic monitor every 30 minutes, the daily dependency watch) attach
// their check runs to whatever commit is newest on main when they start. They test the live site or the advisory
// database, not this commit, so they are set aside: otherwise a monitor that fails because gylio.app is down would
// block the very deploy that fixes it, and a run that is still going would stop a deploy for a minute at random.

import { pathToFileURL } from 'node:url';

const OK = new Set(['success', 'skipped', 'neutral']);
const NOT_ABOUT_THE_COMMIT = new Set(['schedule', 'workflow_dispatch']);

const getJson = (url, fetchImpl) =>
  fetchImpl(url, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'gylio-redeploy' }, signal: AbortSignal.timeout(15_000) });

// Fetches the check runs, or returns the line that explains why it could not.
async function fetchRuns(apiBase, repo, sha, fetchImpl) {
  const url = `${apiBase}/repos/${repo}/commits/${sha}/check-runs?per_page=100`;
  let response;
  try {
    response = await getJson(url, fetchImpl);
  } catch (error) {
    return { line: `Could not reach GitHub to check CI on ${sha} (${error?.cause?.code ?? error?.message ?? error}). Check your connection, or deploy with GYLIO_SKIP_CI_CHECK=1 once you have seen CI green on this commit yourself.` };
  }
  if (!response.ok) {
    return { line: `GitHub answered ${response.status} when asked for CI on ${sha}. If it is 403, the hourly limit for unsigned requests is spent: wait an hour, or deploy with GYLIO_SKIP_CI_CHECK=1 once you have seen CI green yourself.` };
  }
  return { runs: (await response.json()).check_runs ?? [] };
}

// The check suites of workflow runs that a timer or a hand started. When GitHub cannot say, nothing is set aside,
// so the check stays as strict as before rather than looser.
async function fetchSuitesToSetAside(apiBase, repo, sha, fetchImpl) {
  try {
    const response = await getJson(`${apiBase}/repos/${repo}/actions/runs?head_sha=${sha}&per_page=100`, fetchImpl);
    if (!response.ok) return new Map();
    const { workflow_runs: workflowRuns = [] } = await response.json();
    return new Map(workflowRuns.filter((w) => NOT_ABOUT_THE_COMMIT.has(w.event)).map((w) => [w.check_suite_id, w.name]));
  } catch {
    return new Map();
  }
}

export function setAside(runs, suites) {
  const kept = runs.filter((r) => !suites.has(r.check_suite?.id));
  const names = [...new Set(runs.filter((r) => suites.has(r.check_suite?.id)).map((r) => suites.get(r.check_suite.id)))];
  return { kept, note: names.length ? ` Set aside, because they test the live site and not this commit: ${names.join(', ')}.` : '' };
}

export function judgeRuns(repo, sha, runs) {
  if (runs.length === 0) return { ok: false, line: `GitHub has no CI checks for ${sha} yet. Wait until the CI workflow on main has run on this commit.` };
  const pending = runs.filter((r) => r.status !== 'completed').map((r) => r.name);
  const failed = runs.filter((r) => r.status === 'completed' && !OK.has(r.conclusion)).map((r) => `${r.name} (${r.conclusion})`);
  if (failed.length) return { ok: false, line: `CI is not green on ${sha}. Failed: ${failed.join(', ')}. Fix main first: https://github.com/${repo}/commit/${sha}/checks` };
  if (pending.length) return { ok: false, line: `CI is still running on ${sha}: ${pending.join(', ')}. Run this again when it has finished.` };
  return { ok: true, line: `CI passed on ${sha}: ${runs.length} checks green.` };
}

export async function ciStatus(apiBase, repo, sha, fetchImpl = fetch) {
  const { runs, line } = await fetchRuns(apiBase, repo, sha, fetchImpl);
  if (!runs) return { ok: false, line };
  const { kept, note } = setAside(runs, await fetchSuitesToSetAside(apiBase, repo, sha, fetchImpl));
  const verdict = judgeRuns(repo, sha, kept);
  return { ok: verdict.ok, line: verdict.line + note };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [apiBase, repo, sha] = process.argv.slice(2);
  const { ok, line } = await ciStatus(apiBase, repo, sha);
  console.log(line);
  process.exit(ok ? 0 : 1);
}
