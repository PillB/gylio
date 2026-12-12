/** Keeps docs/THREAT_MODEL.md in step with the Worker and the guards it names. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const doc = fs.readFileSync('docs/THREAT_MODEL.md', 'utf8');
const worker = fs.readFileSync('worker/src/index.ts', 'utf8');
const healthPath = /const HEALTH_PATH = '([^']+)'/.exec(worker)![1];

/** Every path the Worker registers a handler on (not middleware), with HEALTH_PATH resolved. */
const workerRoutes = () => {
  const routes = [...worker.matchAll(/\napp\.(?:get|post|put|patch|delete)\((HEALTH_PATH|'([^']+)')/g)].map((m) => (m[1] === 'HEALTH_PATH' ? healthPath : m[2]));
  return [...new Set(routes)].sort();
};

const tableRoutes = () => [...doc.matchAll(/^\| `(\/api[^`]*)` \|/gm)].map((m) => m[1]).sort();

describe('threat model', () => {
  it('lists every route the Worker answers, and no route it does not', () => {
    expect(workerRoutes().length).toBeGreaterThan(10);
    expect(tableRoutes()).toEqual(workerRoutes());
  });

  it('names guards that exist', () => {
    const guards = [...doc.matchAll(/`((?:src|worker|docs)\/[\w./-]+\.(?:ts|tsx|md))`/g)].map((m) => m[1]);
    expect(guards.length).toBeGreaterThan(10);
    expect(guards.filter((file) => !fs.existsSync(file))).toEqual([]);
  });

  // T7: feedback text and other stored strings reach the screen as React text only.
  it('never writes HTML into the page from app code', () => {
    const pattern = 'dangerouslySetInnerHTML|\\.innerHTML\\s*=|insertAdjacentHTML|document\\.write\\(';
    let hits = '';
    try {
      hits = execFileSync('git', ['grep', '-n', '-E', pattern, '--', 'src', ':!*.test.*'], { encoding: 'utf8' });
    } catch (error) {
      // git grep exits 1 when nothing matches; any other exit is a real failure.
      if ((error as { status?: number }).status !== 1) throw error;
    }
    expect(hits).toBe('');
  });
});
