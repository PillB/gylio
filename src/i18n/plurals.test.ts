/**
 * "1 days", "All 1 tasks done", "Best: 1 days" were all on screen: a message that counts something and was written
 * for the plural only. i18next picks the right form from `<key>_one` / `<key>_other` when `count` is passed, so a
 * counted English message must have both. This scans every English catalogue and fails on a message that puts
 * `{{count}}` before a plural noun with no `_one` form beside it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = __dirname;
const NOUNS = 'days|weeks|months|steps|tasks|items|events|sessions|routines|minutes|hours|points|categories|transactions|entries|times|people|reminders|changes|requests';
const COUNTED = new RegExp(`\\{\\{count\\}\\}(?:-| )?(?:${NOUNS})\\b`, 'i');

/** Messages that count something that can never be one, each with the reason. */
const ALWAYS_PLURAL: Record<string, string> = {
  'tasks.focusModeSummary': 'the limit is never below three tasks',
  'billing.free.routines': 'a plan limit ("Up to 3 routines"), never one',
  'welcomeBack.daysPlural': 'the singular is the sibling key welcomeBack.daysSingular',
};

function walk(value: unknown, prefix: string, out: Map<string, string>) {
  if (typeof value === 'string') out.set(prefix, value);
  else if (value && typeof value === 'object') for (const [key, inner] of Object.entries(value)) walk(inner, prefix ? `${prefix}.${key}` : key, out);
}

function catalog(): Map<string, string> {
  const out = new Map<string, string>();
  for (const file of fs.readdirSync(DIR).filter((name) => /\.en\.json$|^en\.json$/.test(name))) {
    const feature = file === 'en.json' ? '' : file.replace('.en.json', '');
    walk(JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8')), feature, out);
  }
  return out;
}

describe('counted English messages have a singular', () => {
  it('no message puts {{count}} before a plural noun without a _one form', () => {
    const messages = catalog();
    const missing = [...messages]
      .filter(([key, text]) => COUNTED.test(text) && !/_(one|other|few|many|zero|two)$/.test(key))
      .filter(([key]) => !messages.has(`${key}_one`) && !(key in ALWAYS_PLURAL) && !Object.keys(ALWAYS_PLURAL).some((known) => key.endsWith(known)))
      .map(([key, text]) => `${key}: "${text}"`);
    expect(missing, 'give each a `_one` and `_other` form (and pass count), or list it in ALWAYS_PLURAL with a reason').toEqual([]);
  });

  it('every _one form has its _other form', () => {
    const messages = catalog();
    const lonely = [...messages.keys()].filter((key) => key.endsWith('_one') && !messages.has(key.replace(/_one$/, '_other')));
    expect(lonely).toEqual([]);
  });
});
