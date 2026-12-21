import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A component that writes an icon in front of a translated label, as in `🍅 {t('tasks.startTimerBtn')}`,
 * shows the icon twice when the dictionary entry starts with the same icon. That reached the
 * live Tasks screen as "🍅 🍅 25 min". This scan reads every component and both dictionaries and
 * fails on any pair that repeats the icon, in either language.
 */
const SRC = path.resolve(__dirname, '..');
const I18N = __dirname;

type Catalog = Record<string, string>;

const flatten = (value: unknown, prefix: string, out: Catalog): Catalog => {
  if (typeof value === 'string') out[prefix] = value;
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) flatten(child, prefix ? `${prefix}.${key}` : key, out);
  }
  return out;
};

const catalogFor = (locale: 'en' | 'es-PE'): Catalog => {
  const files = fs.readdirSync(I18N).filter((f) => f === `${locale}.json` || f.endsWith(`.${locale}.json`));
  return files.reduce<Catalog>((all, f) => flatten(JSON.parse(fs.readFileSync(path.join(I18N, f), 'utf8')), '', all), {});
};

const components = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return components(full);
    return /\.(tsx|jsx)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [full] : [];
  });

/** An icon (any run of pictographs or symbols) written right before a `{t('key'` call. */
const ICON_BEFORE_T = /([\p{Extended_Pictographic}←-⇿⌀-⏿■-◿✀-➿]+)️?\s*\{t\(\s*['"]([\w.]+)['"]/gu;

export const findDoubledIcons = (source: string, catalog: Catalog): string[] =>
  [...source.matchAll(ICON_BEFORE_T)].flatMap(([, icon, key]) => {
    const label = catalog[key];
    return label !== undefined && label.trimStart().startsWith(icon) ? [`${icon} + ${key} = "${label}"`] : [];
  });

describe('icons written next to translated labels', () => {
  it('finds a repeated icon, and leaves a label without one alone', () => {
    const catalog = { 'a.timer': '🍅 {{minutes}} min', 'a.two': 'Just 2 min' };
    expect(findDoubledIcons("<b>🍅 {t('a.timer', { minutes })}</b>", catalog)).toEqual(['🍅 + a.timer = "🍅 {{minutes}} min"']);
    expect(findDoubledIcons("<b>▶ {t('a.two')}</b>", catalog)).toEqual([]);
    expect(findDoubledIcons("<b>{t('a.timer')}</b>", catalog)).toEqual([]);
  });

  for (const locale of ['en', 'es-PE'] as const) {
    it(`shows each icon once in ${locale}`, () => {
      const catalog = catalogFor(locale);
      expect(Object.keys(catalog).length).toBeGreaterThan(500);
      const found = components(SRC).flatMap((file) =>
        findDoubledIcons(fs.readFileSync(file, 'utf8'), catalog).map((hit) => `${path.relative(SRC, file)}: ${hit}`),
      );
      expect(found).toEqual([]);
    });
  }
});
