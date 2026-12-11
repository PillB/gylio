// After `wrangler deploy`: waits until the live site serves the commit just built, then runs the synthetic checks.
// Usage: node live-check.mjs <base-url> <commit>
// Why: a deploy can succeed while the edge still serves the previous version for a moment, and a deploy from a stale
// checkout succeeds too. Reading deployment.json's git_sha (written into the build by write-static.ts, the same field
// PyArcana's build writes) tells the two apart.
// GYLIO_LIVE_TRIES and GYLIO_LIVE_WAIT_MS set the polling (default 36 tries, 5 s apart: three minutes).
import { pathToFileURL } from 'node:url';
import { runChecks } from '../../scripts/smoke-live.mjs';

export async function liveCommit(base) {
  try {
    const response = await fetch(new URL(`/deployment.json?v=${Date.now()}`, base), { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return `HTTP ${response.status}`;
    const body = await response.json();
    return typeof body.git_sha === 'string' ? body.git_sha : 'no git_sha in the answer';
  } catch (error) {
    return `unreachable (${error?.cause?.code ?? error?.message ?? error})`;
  }
}

export async function waitForCommit(base, commit, tries, waitMs) {
  let seen = '';
  for (let i = 0; i < tries; i += 1) {
    seen = await liveCommit(base);
    if (seen === commit) return { ok: true, seen };
    if (i < tries - 1) await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  return { ok: false, seen };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [base, commit] = process.argv.slice(2);
  const tries = Number(process.env.GYLIO_LIVE_TRIES ?? 36);
  const waitMs = Number(process.env.GYLIO_LIVE_WAIT_MS ?? 5000);
  const served = await waitForCommit(base, commit, tries, waitMs);
  if (!served.ok) {
    console.log(`FAIL  ${base} does not serve commit ${commit} yet; it serves: ${served.seen}`);
    process.exit(1);
  }
  console.log(`PASS  ${base} serves commit ${commit}`);
  const checks = await runChecks(base);
  for (const { name, ok, detail } of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  (${detail})`}`);
  process.exit(checks.every((c) => c.ok) ? 0 : 1);
}
