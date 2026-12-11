import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { needsAppChecks } from '../../scripts/ci-scope.mjs';

describe('which pull requests run the browser and time-zone checks', () => {
  it('skips them for documentation alone', () => {
    expect(needsAppChecks(['docs/wiki/LEDGER.md', 'AGENTS.md', 'README.md'])).toBe(false);
  });

  it('runs them when anything outside the documentation changes, the legal texts the app imports included', () => {
    expect(needsAppChecks(['docs/wiki/LEDGER.md', 'src/features/legal/content/terms.en.md'])).toBe(true);
    expect(needsAppChecks(['e2e/README.md'])).toBe(true);
    expect(needsAppChecks(['package.json'])).toBe(true);
    expect(needsAppChecks(['.github/workflows/ci.yml'])).toBe(true);
  });

  it('runs them when there is nothing to compare', () => {
    expect(needsAppChecks([])).toBe(true);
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
    expect(run(base, docs).stdout.trim()).toBe('app=false');
    expect(run(base, code).stdout.trim()).toBe('app=true');
    const unknown = run(base, 'not-a-commit');
    expect(unknown.stdout.trim()).toBe('app=true');
    expect(unknown.stderr).toContain('Could not list the changed files, so every check runs');
  });
});
