/**
 * Dependency advisory budget for CI: fails on a high or critical advisory in any graph that ships, and says which
 * package, which advisory and which version fixes it.
 *
 * Usage: node scripts/audit-budget.mjs <label>=<npm audit --json file> [<label>=<file> ...]
 *
 * Fails closed: a report that npm could not produce (no registry, a broken lockfile) is a failure with npm's own reason,
 * because `npm audit ... || true` writes an error object, and reading that as "no advisories" passed the gate unseen.
 *
 * ACCEPTED lists advisories that are known, judged and waiting on planned work. Each one is printed on every run, so it
 * stays visible, and an entry nothing matches any more is reported so it can be deleted.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const FAILING = ['critical', 'high'];

/** @type {Record<string, string>} */
export const ACCEPTED = {
  // react-router 6 matchPath ReDoS. In this single-page app the path comes from the visitor's own address bar, so the
  // worst case is a link that slows the tab of the person who opens it. Fixed in react-router 7.18.3, a major upgrade
  // of every route; tracked in docs/wiki/LEDGER.md (STEP-CI-003). Delete this entry when react-router-dom is 7.
  'GHSA-x8j4-g9rr-8j87': 'react-router 6 to 7 upgrade, planned (docs/wiki/LEDGER.md STEP-CI-003)',
};

const advisoryId = (url) => String(url ?? '').split('/').pop();

const fixText = (fix) => {
  if (fix === true) return 'npm audit fix';
  if (!fix) return 'no fix published';
  return `${fix.name}@${fix.version}${fix.isSemVerMajor ? ' (major)' : ''}`;
};

/** Every advisory in one npm audit (report version 2) report, one entry per package and advisory. */
export const advisoriesIn = (report) => {
  if (!report || typeof report !== 'object') throw new Error('the audit report is not JSON');
  if (report.error) {
    const { code, summary } = report.error;
    throw new Error(`npm audit did not run: ${[code, summary].filter(Boolean).join(': ') || 'no reason given'}`);
  }
  if (!report.metadata?.vulnerabilities || typeof report.vulnerabilities !== 'object') {
    throw new Error('the audit report has no vulnerabilities section (expected npm audit --json, report version 2)');
  }
  return Object.values(report.vulnerabilities).flatMap((entry) =>
    entry.via
      .filter((via) => typeof via === 'object')
      .map((via) => ({
        package: entry.name,
        severity: via.severity,
        id: advisoryId(via.url),
        title: via.title,
        range: via.range,
        fix: fixText(entry.fixAvailable),
      })),
  );
};

/** Splits the advisories of several labelled reports into those that fail the budget and those accepted. */
export const judge = (reports, accepted = ACCEPTED) => {
  const failing = [];
  const allowed = [];
  const seen = new Set();
  for (const [label, report] of reports) {
    for (const advisory of advisoriesIn(report)) {
      if (!FAILING.includes(advisory.severity)) continue;
      const row = { label, ...advisory };
      if (accepted[advisory.id]) {
        seen.add(advisory.id);
        allowed.push({ ...row, reason: accepted[advisory.id] });
      } else {
        failing.push(row);
      }
    }
  }
  const unused = Object.keys(accepted).filter((id) => !seen.has(id));
  return { failing, allowed, unused };
};

const line = (row) =>
  `  ${row.label}: ${row.package} ${row.severity} ${row.id} "${row.title}" (affected ${row.range}; fix: ${row.fix})`;

export const describe = ({ failing, allowed, unused }) => {
  const out = [];
  if (failing.length) {
    out.push(`${failing.length} high or critical advisor${failing.length === 1 ? 'y' : 'ies'} in shipped dependencies:`);
    out.push(...failing.map(line));
    out.push('Update the named package to the fix version, or, if it cannot be updated yet, add the advisory id to');
    out.push('ACCEPTED in scripts/audit-budget.mjs with the reason and the planned work.');
  } else {
    out.push('No high or critical advisories in shipped dependencies beyond the accepted ones.');
  }
  if (allowed.length) {
    out.push('Accepted for now:');
    out.push(...allowed.map((row) => `${line(row)}; ${row.reason}`));
  }
  if (unused.length) out.push(`No longer found, delete from ACCEPTED: ${unused.join(', ')}`);
  return out.join('\n');
};

const readReport = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`could not read ${path}: ${error instanceof Error ? error.message : error}`);
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (!args.length || args.some((arg) => !arg.includes('='))) {
    console.error('Usage: node scripts/audit-budget.mjs <label>=<npm audit --json file> [...]');
    process.exit(2);
  }
  try {
    const result = judge(args.map((arg) => [arg.slice(0, arg.indexOf('=')), readReport(arg.slice(arg.indexOf('=') + 1))]));
    console.log(describe(result));
    process.exit(result.failing.length ? 1 : 0);
  } catch (error) {
    console.error(`Dependency audit failed closed: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}
