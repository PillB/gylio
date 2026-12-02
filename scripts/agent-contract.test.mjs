import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { COMPLEXITY_CEILING } from '../eslint.complexity.js';

const root = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');

test('exact-case agent path exists and Claude/shared rules resolve it', () => {
  const names = readdirSync(root).filter(name => name.toLowerCase() === 'agent.md');
  assert.deepEqual(names, ['agent.md']);
  for (const file of ['CLAUDE.md', 'AGENTS.md']) {
    const links = [...read(file).matchAll(/\]\((\.\/agent\.md)\)/g)];
    assert.ok(links.length, file + ' must link to ./agent.md');
    for (const link of links) assert.ok(read(link[1]).trim(), file + ' has empty target');
  }
});

function lint(branches) {
  const code = 'function fixture(x) {\n' +
    Array.from({length:branches}, (_,i) => 'if (x === '+i+') x++;').join('\n') +
    '\nreturn x; }';
  const result = spawnSync(process.execPath, [
    new URL('../node_modules/eslint/bin/eslint.js', import.meta.url).pathname,
    '--no-config-lookup', '--stdin', '--stdin-filename', 'fixture.js',
    '--format', 'json', '--rule', JSON.stringify({complexity:['error',COMPLEXITY_CEILING]})
  ], {input:code, encoding:'utf8'});
  assert.ifError(result.error);
  assert.ok([0,1].includes(result.status), 'ESLint invocation failed: '+result.stderr);
  return {status:result.status, messages:JSON.parse(result.stdout)[0].messages};
}

test('complexity accepts boundary 10 and rejects 11 with real ESLint rule', () => {
  assert.equal(COMPLEXITY_CEILING,10);
  assert.deepEqual(lint(9),{status:0,messages:[]});
  const rejected=lint(10);
  assert.equal(rejected.status,1);
  assert.equal(rejected.messages.length,1);
  assert.equal(rejected.messages[0].ruleId,'complexity');
});
