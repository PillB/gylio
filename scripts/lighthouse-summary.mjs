/**
 * Prints the median of each Lighthouse run against each budget in lighthouserc.json, so the numbers are in the job log
 * and the job summary, not only in the uploaded reports. Budgets are set from these medians.
 *
 * Usage: node scripts/lighthouse-summary.mjs lighthouse-reports lighthouserc.json
 *
 * Reads the manifest lhci writes with `upload.target: filesystem` and each run's JSON report. Exits 1 when no run was
 * found, because an empty summary would read as "nothing over budget".
 */
import { appendFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const median = (values) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** The value a budget key names in one report: `categories:performance` is a score, an audit id is its numeric value. */
export const valueOf = (report, key) => {
  if (key.startsWith('categories:')) return report.categories?.[key.slice('categories:'.length)]?.score ?? null;
  return report.audits?.[key]?.numericValue ?? null;
};

const limitOf = (options) => options.minScore ?? options.maxNumericValue;

/** One row per budget: the median across runs, the limit and whether the median is inside it. */
export const summarize = (reports, assertions) =>
  Object.entries(assertions).map(([key, [level, options]]) => {
    const values = reports.map((report) => valueOf(report, key)).filter((value) => typeof value === 'number');
    const value = median(values);
    const limit = limitOf(options);
    const inside = value === null ? false : 'minScore' in options ? value >= limit : value <= limit;
    return { key, level, runs: values.length, median: value, limit, inside };
  });

const format = (value) => (value === null ? 'none' : Number.isInteger(value) ? String(value) : value.toFixed(3));

export const toMarkdown = (rows) => [
  '| Budget | Level | Runs | Median | Limit | Inside |',
  '|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.key} | ${r.level} | ${r.runs} | ${format(r.median)} | ${format(r.limit)} | ${r.inside ? 'yes' : 'NO'} |`),
].join('\n');

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [dir, configPath] = process.argv.slice(2);
  if (!dir || !configPath) {
    console.error('Usage: node scripts/lighthouse-summary.mjs <report dir> <lighthouserc.json>');
    process.exit(2);
  }
  const manifest = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const reports = manifest.map((entry) => JSON.parse(readFileSync(path.resolve(dir, path.basename(entry.jsonPath)), 'utf8')));
  if (!reports.length) {
    console.error(`No Lighthouse runs listed in ${path.join(dir, 'manifest.json')}.`);
    process.exit(1);
  }
  const { assertions } = JSON.parse(readFileSync(configPath, 'utf8')).ci.assert;
  const table = toMarkdown(summarize(reports, assertions));
  console.log(table);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Lighthouse medians\n\n${table}\n`);
}
