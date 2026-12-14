import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// A win card can open at any hour: an evening routine finished at 10 PM showed "You just won
// your morning". The celebration lines must not name a time of day, in either language.
// Trade-off: "tarde" also means "late", so a future line saying "late" in Spanish trips this too;
// reword it ("después") rather than loosening the check.
const PART_OF_DAY = /\b(morning|afternoon|evening|tonight|night|ma[ñn]ana|tarde|noche)\b/i;

const winLines = (locale: string): Record<string, string> => {
  const dict = JSON.parse(fs.readFileSync(path.join(__dirname, `../i18n/${locale}.json`), 'utf8'));
  return Object.fromEntries(
    Object.entries(dict.win as Record<string, unknown>).flatMap(([type, value]) =>
      value && typeof value === 'object'
        ? Object.entries(value as Record<string, string>).map(([part, text]) => [`win.${type}.${part}`, text])
        : [],
    ),
  );
};

describe.each(['en', 'es-PE'])('win card lines (%s)', (locale) => {
  it('name no time of day', () => {
    const lines = winLines(locale);
    expect(Object.keys(lines).length).toBeGreaterThanOrEqual(14);
    expect(Object.entries(lines).filter(([, text]) => PART_OF_DAY.test(text))).toEqual([]);
  });
});
