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

  it('limit the browser install and the browser audit separately, within the job limit, so a slow mirror cannot use up the audit time', () => {
    const minutes = (text: string) => Number(/\n\s+timeout-minutes: (\d+)/.exec(text)?.[1] ?? NaN);
    const problems = workflows.flatMap(({ name, text }) =>
      Object.entries(jobsOf(text)).flatMap(([job, body]) => {
        const steps = body.split(/\n(?= {6}- name: )/).slice(1);
        const install = steps.find((step) => step.includes('playwright install'));
        const audit = steps.find((step) => /npx playwright test\b/.test(step));
        if (!install && !audit) return [];
        // A job that installs browsers without running the e2e suite (the Lighthouse paint probe) needs only the install limit.
        const limits = { job: minutes(body.split(/\n {4}steps:\n/)[0]), install: minutes(install ?? ''), audit: audit ? minutes(audit) : 0 };
        const fits = limits.install + limits.audit < limits.job;
        return Number.isNaN(limits.install) || Number.isNaN(limits.audit) || !fits ? [`${name}: ${job} ${JSON.stringify(limits)}`] : [];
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
});
