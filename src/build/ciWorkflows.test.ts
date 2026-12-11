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
});
