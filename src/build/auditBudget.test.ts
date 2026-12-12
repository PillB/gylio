import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { advisoriesIn, describe as describeResult, judge } from '../../scripts/audit-budget.mjs';

// The shape of `npm audit --omit=dev --json` (report version 2), cut down from real reports of this repository.
const report = (...entries: object[]) => ({
  auditReportVersion: 2,
  vulnerabilities: Object.fromEntries(entries.map((entry) => [(entry as { name: string }).name, entry])),
  metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: entries.length } },
});

const mongodb = {
  name: 'mongodb',
  severity: 'critical',
  isDirect: false,
  via: [
    {
      source: 1,
      name: 'mongodb',
      title: 'MongoDB driver leaks credentials',
      url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc',
      severity: 'critical',
      range: '<6.21.1',
    },
  ],
  fixAvailable: { name: 'mongoose', version: '9.13.4', isSemVerMajor: true },
};
const i18next = {
  name: 'i18next',
  severity: 'moderate',
  via: [{ title: 'deepExtend DoS', url: 'https://github.com/advisories/GHSA-6jcc-5g8w-32mx', severity: 'moderate', range: '<26.3.4' }],
  fixAvailable: { name: 'i18next', version: '27.2.12', isSemVerMajor: true },
};
const reactRouter = {
  name: 'react-router',
  severity: 'high',
  // A string in `via` points at another entry; only the objects are advisories.
  via: [
    'some-parent',
    { title: 'Open redirect', url: 'https://github.com/advisories/GHSA-wrjc-x8rr-h8h6', severity: 'moderate', range: '>=6.0.0 <7.18.0' },
    { title: 'ReDoS in matchPath', url: 'https://github.com/advisories/GHSA-x8j4-g9rr-8j87', severity: 'high', range: '>=6.0.0 <7.18.3' },
  ],
  fixAvailable: { name: 'react-router-dom', version: '7.18.7', isSemVerMajor: true },
};

describe('dependency advisory budget', () => {
  it('fails on a critical advisory and names the package, the advisory and the version that fixes it', () => {
    const result = judge([['server', report(mongodb)]], {});
    expect(result.failing).toHaveLength(1);
    const text = describeResult(result);
    expect(text).toContain('server: mongodb critical GHSA-aaaa-bbbb-cccc');
    expect(text).toContain('fix: mongoose@9.13.4 (major)');
  });

  it('lets moderate advisories through', () => {
    expect(judge([['app', report(i18next)]], {}).failing).toEqual([]);
  });

  it('counts each advisory of a package on its own, so an accepted one does not hide a new one beside it', () => {
    const accepted = { 'GHSA-x8j4-g9rr-8j87': 'router upgrade planned' };
    const newHigh = {
      ...reactRouter,
      via: [...reactRouter.via, { title: 'New flaw', url: 'https://github.com/advisories/GHSA-new0-0000-0000', severity: 'high', range: '<8' }],
    };
    const result = judge([['app', report(newHigh)]], accepted);
    expect(result.failing.map((row: { id: string }) => row.id)).toEqual(['GHSA-new0-0000-0000']);
    expect(result.allowed.map((row: { id: string }) => row.id)).toEqual(['GHSA-x8j4-g9rr-8j87']);
  });

  it('prints accepted advisories on every run and asks for an entry nothing matches any more to be deleted', () => {
    const accepted = { 'GHSA-x8j4-g9rr-8j87': 'router upgrade planned', 'GHSA-gone-0000-0000': 'fixed long ago' };
    const text = describeResult(judge([['app', report(reactRouter)]], accepted));
    expect(text).toContain('Accepted for now:');
    expect(text).toContain('GHSA-x8j4-g9rr-8j87');
    expect(text).toContain('router upgrade planned');
    expect(text).toContain('delete from ACCEPTED: GHSA-gone-0000-0000');
  });

  it('fails closed when npm audit could not run, with npm’s reason, where the old check read it as no advisories', () => {
    const offline = { error: { code: 'ENOTFOUND', summary: 'request to https://registry.npmjs.org failed' } };
    // The check this replaces read `(api.metadata?.vulnerabilities ?? {}).high`, which is undefined here, and passed.
    expect(() => advisoriesIn(offline)).toThrow('npm audit did not run: ENOTFOUND: request to https://registry.npmjs.org failed');
    expect(() => advisoriesIn({ auditReportVersion: 2 })).toThrow('no vulnerabilities section');
  });
});

describe('the audit budget run as CI runs it', () => {
  const run = (files: Record<string, unknown>) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-budget-'));
    const args = Object.entries(files).map(([label, content]) => {
      const file = path.join(dir, `${label}.json`);
      fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
      return `${label}=${file}`;
    });
    return spawnSync(process.execPath, ['scripts/audit-budget.mjs', ...args], { encoding: 'utf8' });
  };

  it('exits 1 on a high advisory in any of the graphs, the react-router one included, and 0 on moderates alone', () => {
    const failed = run({ app: report(i18next), worker: report(), server: report(mongodb) });
    expect(failed.status).toBe(1);
    expect(failed.stdout).toContain('server: mongodb critical');

    const router = run({ app: report(reactRouter), worker: report(), server: report() });
    expect(router.status).toBe(1);
    expect(router.stdout).toContain('app: react-router high GHSA-x8j4-g9rr-8j87');

    const passed = run({ app: report(i18next), worker: report(), server: report() });
    expect(passed.stdout).toContain('No high or critical advisories');
    expect(passed.status).toBe(0);
  });

  it('exits 1 with the file named when a report is not JSON', () => {
    const broken = run({ app: 'npm ERR! code ELOCKVERIFY' });
    expect(broken.status).toBe(1);
    expect(broken.stderr).toMatch(/Dependency audit failed closed: could not read .*app\.json/);
  });
});

describe('CI wiring', () => {
  const ci = fs.readFileSync('.github/workflows/ci.yml', 'utf8');
  const watch = fs.readFileSync('.github/workflows/dependency-watch.yml', 'utf8');

  it('budgets the app, the Worker and the legacy server, not the legacy server alone', () => {
    for (const workflow of [ci, watch]) {
      expect(workflow).toContain('node scripts/audit-budget.mjs app=npm-audit-app.json worker=npm-audit-worker.json server=npm-audit-server.json');
      expect(workflow).toContain('npm audit --omit=dev --prefix worker --json > npm-audit-worker.json');
    }
  });

  it('checks main every day, so a new advisory shows on main before it fails pull requests that did not cause it', () => {
    expect(watch).toMatch(/schedule:\s*\n\s*- cron: /);
  });
});
