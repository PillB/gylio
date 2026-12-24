import { describe, expect, it } from 'vitest';
import en from './catalog.en.js';
import es from './catalog.es-PE.js';
import { mergeCatalog } from './mergeCatalog.js';

// The parity check compares the two languages with each other, so a key that neither has passes it, and the screen
// shows the English fallback to everyone. The whole daily view shipped that way.
const sources = import.meta.glob(['../**/*.{ts,tsx,js,jsx}', '!../**/*.test.*'], { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>;

const usedKeys = Object.entries(sources).flatMap(([file, text]) =>
  [...text.matchAll(/\bt\(\s*'([A-Za-z0-9_.-]+)'/g)].map((match) => ({ file, key: match[1] }))
);

const has = (catalog: unknown, key: string) =>
  [key, `${key}_one`, `${key}_other`].some(
    (candidate) => candidate.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], catalog) !== undefined
  );

describe('every key the code asks for is in the catalogues', () => {
  it('finds the calls it is checking', () => {
    expect(usedKeys.length).toBeGreaterThan(500);
  });

  it.each([
    ['en', en],
    ['es-PE', es],
  ])('%s', (_language, { base, features }) => {
    const catalog = mergeCatalog(base, features);
    expect(usedKeys.filter(({ key }) => !has(catalog, key)).map(({ file, key }) => `${key} (${file})`)).toEqual([]);
  });
});
