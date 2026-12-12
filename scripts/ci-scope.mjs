/**
 * Decides whether a pull request needs the browser audits and the time-zone runs, from the files it changes.
 * A change to documentation alone (docs/ and the Markdown files at the top of the repository) does not: the quality
 * job still runs every unit test, including the ones that check the documents against the code. Everything else does,
 * including the legal texts, which the app imports from src/features/legal/content.
 *
 * Usage: node scripts/ci-scope.mjs <base sha> <head sha>
 * Prints `app=true|false` for $GITHUB_OUTPUT. Fails open: if git cannot list the changes, the full suite runs.
 */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const isDocumentation = (file) => file.startsWith('docs/') || (!file.includes('/') && file.endsWith('.md'));

/** True unless every changed file is documentation; an empty list (nothing to compare) runs everything. */
export const needsAppChecks = (files) => files.length === 0 || !files.every(isDocumentation);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [base, head] = process.argv.slice(2);
  let files = [];
  try {
    if (base && head) files = execFileSync('git', ['diff', '--name-only', `${base}...${head}`], { encoding: 'utf8' }).split('\n').filter(Boolean);
  } catch (error) {
    console.error(`Could not list the changed files, so every check runs: ${error instanceof Error ? error.message : error}`);
  }
  const app = needsAppChecks(files);
  console.error(`${files.length} changed file(s); ${app ? 'browser and time-zone checks run' : 'documentation only, browser and time-zone checks skipped'}`);
  console.log(`app=${app}`);
}
