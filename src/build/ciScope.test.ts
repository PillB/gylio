import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { needsAppChecks } from '../../scripts/ci-scope.mjs';

describe('which pull requests run the browser and time-zone checks', () => {
  // Each case is compared with its files beside the answer, so a failure shows which change was judged wrong.
  const judged = (files: string[]) => ({ files, app: needsAppChecks(files) });

  it('skips them for documentation alone', () => {
    const files = ['docs/wiki/LEDGER.md', 'AGENTS.md', 'README.md'];
    expect(judged(files)).toEqual({ files, app: false });
  });

  it.each([
    [['docs/wiki/LEDGER.md', 'src/features/legal/content/terms.en.md']],
    [['e2e/README.md']],
    [['package.json']],
    [['.github/workflows/ci.yml']],
  ])('runs them when anything outside the documentation changes, the legal texts the app imports included: %j', (files) => {
    expect(judged(files)).toEqual({ files, app: true });
  });

  it('runs them when there is nothing to compare', () => {
    expect(judged([])).toEqual({ files: [], app: true });
  });

  it('reads the changes of a real branch with git, and runs everything when git cannot', () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-scope-'));
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: repo, encoding: 'utf8' }).trim();
    git('init', '-q');
    fs.writeFileSync(path.join(repo, 'README.md'), 'a');
    git('add', '.');
    git('commit', '-qm', 'base');
    const base = git('rev-parse', 'HEAD');
    fs.mkdirSync(path.join(repo, 'docs'));
    fs.writeFileSync(path.join(repo, 'docs/x.md'), 'b');
    git('add', '.');
    git('commit', '-qm', 'docs');
    const docs = git('rev-parse', 'HEAD');
    fs.writeFileSync(path.join(repo, 'app.js'), 'c');
    git('add', '.');
    git('commit', '-qm', 'code');
    const code = git('rev-parse', 'HEAD');

    const script = path.resolve('scripts/ci-scope.mjs');
    const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { cwd: repo, encoding: 'utf8' });
    expect({ range: 'docs only', out: run(base, docs).stdout.trim() }).toEqual({ range: 'docs only', out: 'app=false' });
    expect({ range: 'with code', out: run(base, code).stdout.trim() }).toEqual({ range: 'with code', out: 'app=true' });
    const unknown = run(base, 'not-a-commit');
    expect(unknown.stdout.trim()).toBe('app=true');
    expect(unknown.stderr).toContain('Could not list the changed files, so every check runs');
  });
});
