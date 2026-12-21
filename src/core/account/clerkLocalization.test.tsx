import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';
import { esMX } from '@clerk/localizations/es-MX';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { loadClerkLocalization, wantsSpanishClerk } from './clerkLocalization';

const seen: Array<unknown> = [];
const appearances: Array<unknown> = [];
vi.mock('@clerk/clerk-react', () => ({
  ClerkProvider: ({ localization, appearance, children }: { localization?: unknown; appearance?: unknown; children: React.ReactNode }) => {
    seen.push(localization);
    appearances.push(appearance);
    return <>{children}</>;
  },
}));

const { LocalizedClerkProvider } = await import('./LocalizedClerkProvider');
const last = () => seen[seen.length - 1];

describe('loadClerkLocalization', () => {
  it.each([
    ['es-PE', true],
    ['es', true],
    ['ES-pe', true],
    ['en', false],
    ['en-US', false],
    [undefined, false],
  ])('%s wants Spanish: %s', async (language, spanish) => {
    expect(wantsSpanishClerk(language), `wantsSpanishClerk(${String(language)})`).toBe(spanish);
    expect(await loadClerkLocalization(language), `Clerk words for ${String(language)}`).toBe(spanish ? esMX : undefined);
  });

  it('gives Spanish words for the sign-in card, not the English defaults', async () => {
    const spanish = await loadClerkLocalization('es-PE');
    expect(spanish?.signIn?.start?.title, 'sign-in title in es-PE').toMatch(/sesi[oó]n/i);
  });
});

describe('LocalizedClerkProvider', () => {
  beforeEach(() => {
    seen.length = 0;
    appearances.length = 0;
  });

  async function renderIn(lng: string) {
    const i18n = i18next.createInstance();
    await i18n.use(initReactI18next).init({ lng, resources: { en: {}, 'es-PE': {} }, fallbackLng: 'en' });
    render(
      <I18nextProvider i18n={i18n}>
        <LocalizedClerkProvider publishableKey="pk_test_x">
          <span>app</span>
        </LocalizedClerkProvider>
      </I18nextProvider>,
    );
    return i18n;
  }

  it('follows the language picker without a reload', async () => {
    const i18n = await renderIn('en');
    expect(last(), 'English first: Clerk keeps its own words').toBeUndefined();
    await act(async () => {
      await i18n.changeLanguage('es-PE');
    });
    await waitFor(() => expect(last(), 'after switching to Español (Perú)').toBe(esMX));
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    await waitFor(() => expect(last(), 'after switching back to English').toBeUndefined());
    // Clerk restyles the card whenever it gets a new appearance object, so a language switch must not make one.
    expect(new Set(appearances).size, `distinct appearance objects over ${appearances.length} renders`).toBe(1);
    expect(appearances[0], 'card sized to its box').toBeDefined();
  });

  it('a person who starts in Spanish gets the Spanish card', async () => {
    await renderIn('es-PE');
    await waitFor(() => expect(last(), 'Spanish from the first load').toBe(esMX));
  });

  it('switching back to English before the Spanish words arrive keeps English', async () => {
    const i18n = await renderIn('es-PE');
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    // Give the abandoned Spanish fetch time to resolve; it must not win over the newer choice.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(last(), 'English, though the Spanish fetch finished later').toBeUndefined();
  });
});
