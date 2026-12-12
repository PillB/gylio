import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = '.github/workflows';
const workflows = fs
  .readdirSync(dir)
  .filter((name) => name.endsWith('.yml'))
  .map((name) => ({ name, text: fs.readFileSync(path.join(dir, name), 'utf8') }));

/** The jobs of a workflow as `name -> body`, read from the two-space indented keys under `jobs:`. */
const jobsOf = (text: string) => {
  const body = text.slice(text.indexOf('\njobs:\n') + '\njobs:\n'.length);
  const parts = body.split(/\n(?= {2}[\w-]+:\n)/);
  return Object.fromEntries(parts.map((part) => [part.trim().split(':')[0], part]));
};

describe('GitHub workflows', () => {
  it('start CI for a pull request into any branch, so a pull request stacked on another one gets checks', () => {
    const ci = workflows.find((workflow) => workflow.name === 'ci.yml')!.text;
    const trigger = ci.slice(ci.indexOf('\non:\n'), ci.indexOf('\npermissions:'));
    expect(trigger).toMatch(/\n {2}pull_request:\n/);
    expect(trigger).not.toMatch(/pull_request:\n(?: {4}#.*\n)* {4}branches:/);
  });

  it('give every job a time limit, so a hung step frees its runner instead of holding it for the 6 hour default', () => {
    const missing = workflows.flatMap(({ name, text }) =>
      Object.entries(jobsOf(text))
        .filter(([, job]) => job.includes('runs-on:') && !/\n {4}timeout-minutes: \d+/.test(job))
        .map(([job]) => `${name}: ${job}`),
    );
    expect(missing).toEqual([]);
  });

  // On Dec 11 the Ubuntu mirror twice took 10 to 15 minutes for the browsers' system packages and cancelled passing
  // WebKit audits, so the e2e suite runs in Playwright's own image, and any job that still installs browsers limits that step.
  const minutes = (text: string) => Number(/\n\s+timeout-minutes: (\d+)/.exec(text)?.[1] ?? NaN);
  const stepsOf = (job: string) => job.split(/\n(?= {6}- name: )/).slice(1);
  const lockedPlaywright = JSON.parse(fs.readFileSync('package-lock.json', 'utf8')).packages['node_modules/@playwright/test'].version;

  it('run the e2e suite in the Playwright image of the locked version, with an audit limit inside the job limit', () => {
    const problems = workflows.flatMap(({ name, text }) =>
      Object.entries(jobsOf(text)).flatMap(([job, body]) => {
        const audit = stepsOf(body).find((step) => /npx playwright test\b/.test(step));
        if (!audit) return [];
        const image = /\n {4}container:\n {6}image: mcr\.microsoft\.com\/playwright:v([\d.]+)-/.exec(body)?.[1] ?? 'none';
        const limits = { job: minutes(body.split(/\n {4}steps:\n/)[0]), audit: minutes(audit) };
        const ok = image === lockedPlaywright && limits.audit < limits.job;
        return ok ? [] : [`${name}: ${job} image ${image} (lock ${lockedPlaywright}) ${JSON.stringify(limits)}`];
      }),
    );
    expect(problems).toEqual([]);
  });

  it('limit any browser install step separately, within the job limit, so a slow mirror fails that step by name', () => {
    const problems = workflows.flatMap(({ name, text }) =>
      Object.entries(jobsOf(text)).flatMap(([job, body]) => {
        const install = stepsOf(body).find((step) => step.includes('playwright install'));
        if (!install) return [];
        const limits = { job: minutes(body.split(/\n {4}steps:\n/)[0]), install: minutes(install) };
        return limits.install < limits.job ? [] : [`${name}: ${job} ${JSON.stringify(limits)}`];
      }),
    );
    expect(problems).toEqual([]);
  });

  it('upload no dot-folder without include-hidden-files, which upload-artifact skips with only a notice', () => {
    const silent = workflows.flatMap(({ name, text }) =>
      text
        .split(/\n(?= {6}- name: )/)
        .filter((step) => step.includes('actions/upload-artifact@'))
        .filter((step) => /\n\s+(?:path: |- )\.[\w-]+\//.test(step) && !step.includes('include-hidden-files: true'))
        .map((step) => `${name}: ${step.trim().split('\n')[0]}`),
    );
    expect(silent).toEqual([]);
  });

  it('compare screenshots with the images of the newest main, and let only main write and keep them', () => {
    const browser = jobsOf(workflows.find((workflow) => workflow.name === 'ci.yml')!.text).browser;
    const steps = stepsOf(browser);
    const restore = steps.find((step) => step.includes('actions/cache/restore@'))!;
    const compare = steps.find((step) => step.includes('- name: Screenshot comparison'))!;
    const save = steps.find((step) => step.includes('actions/cache/save@'))!;
    expect(restore).toMatch(/restore-keys: visual-baselines-\n/);
    expect(save).toMatch(/if: github\.ref == 'refs\/heads\/main' && success\(\)/);
    // Main writes every image and then checks a second run against them; a pull request may only add missing ones.
    expect(compare).toMatch(/--update-snapshots=all\n\s+npx playwright test e2e\/visual\.spec\.ts --project=chromium --update-snapshots=none/);
    expect(compare).toMatch(/else\n\s+npx playwright test e2e\/visual\.spec\.ts --project=chromium --update-snapshots=missing\n/);
    expect(minutes(compare)).toBeLessThanOrEqual(5);
    expect(steps.indexOf(restore)).toBeLessThan(steps.indexOf(compare));
    expect(steps.indexOf(compare)).toBeLessThan(steps.indexOf(save));
  });
});
