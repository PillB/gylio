import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import CategorySection from './CategorySection';
import PlannedActualSection from './PlannedActualSection';

// Both budget panels used to print two numbers with a slash between them, in opposite orders:
// a category read "0.00 / 800.00" (spent, then planned) and Planned vs actual read
// "1350.00 / 0.00" (planned, then spent). These tests render both with the shipped dictionary
// and check that each says the same thing in the same words.

const dictionaries = Object.fromEntries(
  (['en', 'es-PE'] as const).map((locale) => [
    locale,
    JSON.parse(fs.readFileSync(path.join(__dirname, `../../../i18n/${locale}.json`), 'utf8')) as Record<string, unknown>,
  ]),
);
const lang = vi.hoisted(() => ({ current: 'en' as 'en' | 'es-PE' }));

const lookup = (key: string): unknown =>
  key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), dictionaries[lang.current]);

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallbackOrOptions?: string | Record<string, unknown>, maybeOptions?: Record<string, unknown>) => {
      const options = typeof fallbackOrOptions === 'object' ? fallbackOrOptions : maybeOptions ?? {};
      const found = lookup(key);
      const text = typeof found === 'string' ? found : typeof fallbackOrOptions === 'string' ? fallbackOrOptions : key;
      return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(options[name] ?? ''));
    },
  }),
}));

afterEach(() => cleanup());

const totals = (need: number, want: number) => ({ NEED: need, WANT: want, GOAL: 0, DEBT: 0 });

describe.each(['en', 'es-PE'] as const)('spent against planned (%s)', (locale) => {
  const expected = (spent: string, planned: string) => {
    const template = (dictionaries[locale].budget as Record<string, string>).spentOfPlanned;
    return template.replace('{{spent}}', spent).replace('{{planned}}', planned);
  };

  it('a category and the Planned vs actual panel name the spent figure first, in the same words', () => {
    lang.current = locale;
    render(
      <CategorySection
        categories={[{ name: 'Housing', type: 'NEED', plannedAmount: 800 }]}
        spentByCategory={new Map([['Housing', 120]])}
        onAdd={async () => true}
        onAddMany={async () => true}
        onRemove={() => undefined}
        onEdit={async () => true}
      />,
    );
    render(<PlannedActualSection planned={totals(1350, 200)} actual={totals(120, 0)} />);
    expect(screen.getByText(expected('120.00', '800.00'))).toBeTruthy();
    expect(screen.getByText(expected('120.00', '1350.00'))).toBeTruthy();
    expect(screen.getByText(expected('0.00', '200.00'))).toBeTruthy();
    expect(screen.queryByText(/\d \/ \d/)).toBeNull();
  });
});
