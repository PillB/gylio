// Holds worker/REDEPLOY.md to the scripts it describes, as PyArcana's tests/redeploy-runbook.test.mjs does for its
// billing runbook. Each check also runs against a drifted copy of the runbook and must fail there, so a check that
// passes on anything cannot slip in.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const worker = path.join(import.meta.dirname, '..', '..');
const repo = path.join(worker, '..');
const runbook = readFileSync(path.join(worker, 'REDEPLOY.md'), 'utf8');
const scriptsDir = path.join(worker, 'scripts');
const scripts = readdirSync(scriptsDir)
  .filter((name) => /\.(sh|mjs|ts)$/.test(name))
  .map((name) => readFileSync(path.join(scriptsDir, name), 'utf8'))
  .join('\n');

// Output the runbook quotes: backticked text that is a stage banner, or a full sentence the run prints.
export function quotedOutput(text: string): string[] {
  // Fenced blocks are commands to type, not output, and their ``` would pair up the wrong backticks.
  return [...text.replace(/```[\s\S]*?```/g, '').matchAll(/`([^`\n]+)`/g)]
    .map((m) => m[1])
    .filter((q) => /^== \d\/5 /.test(q) || (/^[A-Z][^`]*\.$/.test(q) && q.includes(' ')));
}

// The fixed pieces of a quoted line, between placeholders such as <sha> or a bare N for a number.
const fixedPieces = (line: string) =>
  line
    .replace(/^== /, '')
    .split(/<[^>]+>|\bN\b/)
    .map((piece) => piece.trim())
    .filter((piece) => piece.length > 1);

export function missingOutput(text: string, source: string): string[] {
  return quotedOutput(text).filter((line) => !fixedPieces(line).every((piece) => source.includes(piece)));
}

export function missingPaths(text: string, root: string): string[] {
  const paths = [...text.matchAll(/`((?:worker|docs|scripts|src)\/[\w./-]+)`/g)].map((m) => m[1]);
  const linked = [...text.matchAll(/\]\((\.\.\/[\w./-]+)\)/g)].map((m) => path.relative(root, path.join(root, 'worker', m[1])));
  return [...new Set([...paths, ...linked])].filter((p) => !existsSync(path.join(root, p)));
}

export function unlistedOverrides(text: string, source: string): string[] {
  const read = new Set([...source.matchAll(/\bGYLIO_[A-Z_]+\b/g)].map((m) => m[0]));
  return [...read].filter((name) => !text.includes(`| \`${name}\` |`)).sort();
}

export function stagesInOrder(text: string): boolean {
  const stages = [...text.matchAll(/`== (\d)\/5 /g)].map((m) => Number(m[1]));
  return stages.length === 5 && stages.every((n, i) => n === i + 1);
}

const SECRET = /\b(pk_live_[A-Za-z0-9]{8,}|sk_live_[A-Za-z0-9]+|[A-Za-z0-9_-]{40})\b/;

describe('worker/REDEPLOY.md matches the scripts', () => {
  it('quotes at least the five stage banners and the stop message', () => {
    expect(quotedOutput(runbook).length).toBeGreaterThanOrEqual(8);
    expect(quotedOutput(runbook)).toContain('Nothing was deployed.');
  });

  it('every line it quotes as output is printed by a script', () => {
    expect(missingOutput(runbook, scripts)).toEqual([]);
    expect(missingOutput(runbook.replace('Checking the branch', 'Checking your branch'), scripts)).toEqual(['== 1/5  Checking your branch']);
  });

  it('lists the stages 1/5 to 5/5 in order', () => {
    expect(stagesInOrder(runbook)).toBe(true);
    expect(stagesInOrder(runbook.replace('`== 4/5', '`== 6/5'))).toBe(false);
  });

  it('every repository path it names exists', () => {
    expect(missingPaths(runbook, repo)).toEqual([]);
    expect(missingPaths(`${runbook}\nSee \`worker/scripts/rollback.sh\`.`, repo)).toEqual(['worker/scripts/rollback.sh']);
  });

  it('names every GYLIO_ override the scripts read', () => {
    expect(unlistedOverrides(runbook, scripts)).toEqual([]);
    expect(unlistedOverrides(runbook.replace('| `GYLIO_LIVE_TRIES` |', '| LIVE_TRIES |'), scripts)).toEqual(['GYLIO_LIVE_TRIES']);
  });

  it('holds no key or token', () => {
    expect(SECRET.test(runbook)).toBe(false);
    expect(SECRET.test(`${runbook}\npk_live_abcdefgh12345678`)).toBe(true);
  });

  it('is linked from the go-live manual and the deployment page', () => {
    for (const doc of ['CLOUDFLARE_GO_LIVE_MANUAL.md', 'PRODUCTION_DEPLOYMENT.md']) {
      expect(readFileSync(path.join(repo, 'docs', doc), 'utf8')).toContain('worker/REDEPLOY.md');
    }
  });
});
