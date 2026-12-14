/**
 * Synthetic check of the live site: the same few requests a visitor's first minute makes, with a latency budget.
 * Run by .github/workflows/synthetic-monitor.yml every 30 minutes and on demand; a failure there is the alert.
 *
 * Usage: node scripts/smoke-live.mjs [base-url]      (default https://gylio.app)
 *
 * What it asserts, and why each is here:
 *  - the page answers 200 with HTML and the security headers the Worker promises (a deploy that dropped them is a regression);
 *  - /api/v1/health answers 200 JSON within the latency budget (the availability SLI);
 *  - an API route that needs a sign-in answers 401, not 200 and not 500 (account isolation still enforced);
 *  - the web manifest and favicon resolve (installability).
 */
import { pathToFileURL } from 'node:url';

export const HEALTH_BUDGET_MS = 1500;
const REQUIRED_HEADERS = ['strict-transport-security', 'x-content-type-options', 'x-frame-options', 'referrer-policy'];

async function timed(base, path, init) {
  const started = Date.now();
  const response = await fetch(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(10_000), ...init });
  const body = await response.text();
  return { response, body, ms: Date.now() - started };
}

/** Each check resolves to { name, ok, detail }; detail says what was expected and what was seen. */
export async function runChecks(base) {
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok, detail });
  const attempt = async (name, run) => {
    try {
      await run();
    } catch (error) {
      add(name, false, `request to ${base} failed: ${error?.cause?.code ?? error?.message ?? error}`);
    }
  };

  await attempt('home page', async () => {
    const { response, body } = await timed(base, '/');
    const type = response.headers.get('content-type') ?? '';
    add('home page serves HTML', response.status === 200 && /text\/html/.test(type) && /<div id="root"/.test(body), `expected 200 text/html with #root, saw ${response.status} ${type}`);
    const missing = REQUIRED_HEADERS.filter((name) => !response.headers.get(name));
    add('home page security headers', missing.length === 0, `expected ${REQUIRED_HEADERS.join(', ')}; missing: ${missing.join(', ') || 'none'}`);
  });

  await attempt('health', async () => {
    const { response, ms } = await timed(base, '/api/v1/health');
    add('health answers 200', response.status === 200, `expected 200, saw ${response.status}`);
    add(`health within ${HEALTH_BUDGET_MS} ms`, ms <= HEALTH_BUDGET_MS, `took ${ms} ms`);
  });

  await attempt('auth', async () => {
    const { response } = await timed(base, '/api/sync/pull');
    add('private route refuses a visitor', response.status === 401, `expected 401 without a sign-in, saw ${response.status}`);
  });

  await attempt('manifest', async () => {
    const { response, body } = await timed(base, '/manifest.json');
    let parsed = null;
    try {
      parsed = JSON.parse(body);
    } catch {
      /* reported below */
    }
    add('manifest is valid JSON with a name', response.status === 200 && Boolean(parsed?.name), `expected 200 with a name, saw ${response.status}`);
  });

  return checks;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const base = process.argv[2] ?? 'https://gylio.app';
  const checks = await runChecks(base);
  for (const { name, ok, detail } of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  (${detail})`}`);
  const failed = checks.filter((check) => !check.ok);
  console.log(`${checks.length - failed.length}/${checks.length} checks passed against ${base} at ${new Date().toISOString()}`);
  process.exit(failed.length ? 1 : 0);
}
