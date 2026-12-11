import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guards for the writing-style rule in AGENTS.md ("Writing style: plain words, no AI tells").
 *
 * Em dashes: the catalogs held 363 when the rule was added (2026-12-11). Rewriting them all is its own copy task, so
 * this is a ratchet: a catalog may not gain one, and when one is removed the baseline below must come down with it,
 * so the gain is kept. Words: none of these were in any catalog when the rule was added, so the limit is zero.
 * "unlock" is left out on purpose: rewards in this app are literally unlocked.
 */
const EM_DASH_BASELINE: Record<string, number> = {
  'admin.en.json': 1,
  'admin.es-PE.json': 1,
  'en.json': 179,
  'es-PE.json': 174,
  'onboarding.en.json': 4,
  'onboarding.es-PE.json': 4,
};
const BANNED_WORDS = /\b(seamless(ly)?|delve|pivotal|robust|crucial|foster|testament|tapestry|elevate|journey|game-?changer|cutting-edge)\b/gi;

const dir = path.join(import.meta.dirname);
const catalogs = readdirSync(dir).filter((file) => file.endsWith('.json')).sort();

describe('app copy follows the writing-style rule', () => {
  it('finds the catalogs', () => {
    expect(catalogs.length, `JSON catalogs in ${dir}`).toBeGreaterThanOrEqual(10);
  });

  it.each(catalogs)('%s gains no em dash, and the baseline follows every one removed', (file) => {
    const text = readFileSync(path.join(dir, file), 'utf8');
    const count = text.split('\u2014').length - 1;
    const allowed = EM_DASH_BASELINE[file] ?? 0;
    expect(count, `${file} has ${count} em dashes; the baseline allows ${allowed}. Rewrite the new ones as a comma, colon or full stop.`).toBeLessThanOrEqual(allowed);
    expect(count, `${file} is down to ${count} em dashes: set EM_DASH_BASELINE['${file}'] to ${count} so the gain is kept.`).toBe(allowed);
  });

  it.each(catalogs)('%s uses none of the inflated words AI text is known for', (file) => {
    const found = readFileSync(path.join(dir, file), 'utf8').match(BANNED_WORDS) ?? [];
    expect(found, `${file}: say it plainly instead of ${found.join(', ')}`).toEqual([]);
  });
});
