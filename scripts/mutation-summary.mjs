/**
 * The mutation score per file and the changes no test noticed, from Stryker's JSON report, for the job log and the job
 * summary (the uploaded HTML report needs a download to read).
 *
 * Usage: node scripts/mutation-summary.mjs reports/mutation/mutation.json
 *
 * Score as Stryker counts it: detected (killed or timed out) over detected plus undetected (survived or not covered by
 * any test). Mutants that could not compile or were ignored are left out of both.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DETECTED = new Set(['Killed', 'Timeout']);
const UNDETECTED = new Set(['Survived', 'NoCoverage']);

const scoreOf = (mutants) => {
  const detected = mutants.filter((m) => DETECTED.has(m.status)).length;
  const undetected = mutants.filter((m) => UNDETECTED.has(m.status)).length;
  return { detected, undetected, score: detected + undetected ? (100 * detected) / (detected + undetected) : null };
};

/** Per-file and total scores, and every undetected change with its place, sorted by file and line. */
export const summarize = (report) => {
  const files = Object.entries(report.files ?? {}).map(([file, { mutants }]) => ({ file, ...scoreOf(mutants) }));
  const all = Object.values(report.files ?? {}).flatMap(({ mutants }) => mutants);
  const survivors = Object.entries(report.files ?? {})
    .flatMap(([file, { mutants }]) => mutants.filter((m) => UNDETECTED.has(m.status)).map((m) => ({ file, line: m.location.start.line, mutator: m.mutatorName, replacement: m.replacement ?? '', status: m.status })))
    .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  return { total: scoreOf(all), files: files.sort((a, b) => a.file.localeCompare(b.file)), survivors };
};

const pct = (score) => (score === null ? 'n/a' : `${score.toFixed(1)}%`);

export const toMarkdown = ({ total, files, survivors }, limit = 40) => [
  `Mutation score: **${pct(total.score)}** (${total.detected} detected, ${total.undetected} not detected)`,
  '',
  '| File | Score | Detected | Not detected |',
  '|---|---|---|---|',
  ...files.map((f) => `| ${f.file} | ${pct(f.score)} | ${f.detected} | ${f.undetected} |`),
  '',
  survivors.length ? `Changes no test noticed (first ${Math.min(limit, survivors.length)} of ${survivors.length}):` : 'Every change was noticed by a test.',
  ...survivors.slice(0, limit).map((s) => `- ${s.file}:${s.line} ${s.mutator} (${s.status}): \`${s.replacement.replace(/\s+/g, ' ').slice(0, 80)}\``),
].join('\n');

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const file = process.argv[2];
  if (!file || !existsSync(file)) {
    console.error(`No Stryker report at ${file ?? '(none given)'}: the mutation run did not finish.`);
    process.exit(1);
  }
  const text = toMarkdown(summarize(JSON.parse(readFileSync(file, 'utf8'))));
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Mutation testing\n\n${text}\n`);
}
