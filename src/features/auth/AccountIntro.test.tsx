import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import i18n, { ready as languageReady } from '../../i18n/i18n.js';

// The account forms come from the sign-in service; stand-ins mark where each one sits on the page.
vi.mock('@clerk/clerk-react', () => ({
  ClerkLoading: () => null,
  ClerkFailed: () => null,
  SignIn: () => <p>sign-in form</p>,
  SignUp: () => <p>sign-up form</p>,
}));
vi.mock('../../core/context/ThemeContext', async () => {
  const { themes } = await import('../../core/themes');
  return { useTheme: () => ({ theme: themes.light }) };
});

import SignInPage from './SignInPage';
import SignUpPage from './SignUpPage';

beforeAll(() => languageReady);
beforeEach(async () => {
  await i18n.changeLanguage('en');
});
afterEach(cleanup);

const show = (page: React.ReactElement) =>
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>{page}</MemoryRouter>
    </I18nextProvider>,
  );

/** The paragraph that holds `text`, and whether it comes before the form named `form` on the page. */
const introBefore = (text: RegExp, form: string) => {
  const intro = screen.getByText(text);
  const formNode = screen.getByText(form);
  return { intro, before: Boolean(intro.compareDocumentPosition(formNode) & Node.DOCUMENT_POSITION_FOLLOWING) };
};

describe('what a visitor reads above the account forms', () => {
  it.each([
    ['sign-in', <SignInPage key="in" />, 'sign-in form'],
    ['sign-up', <SignUpPage key="up" />, 'sign-up form'],
  ])('the %s page says what GYLIO is and that the free plan covers it, above the form', (_name, page, form) => {
    show(page);
    const { intro, before } = introBefore(/Get Your Life In Order/, form);
    // The free plan is the subject, so it is clear what it covers.
    expect(intro.textContent, 'intro text').toMatch(/The free plan keeps your tasks, calendar and budget/);
    expect(intro.textContent, 'intro text').toMatch(/break a big task into small steps/);
    expect(before, `the intro should come before "${form}"`).toBe(true);
  });

  it('says the same in Spanish', async () => {
    await i18n.changeLanguage('es-PE');
    show(<SignUpPage />);
    const { intro, before } = introBefore(/pon tu vida en orden/, 'sign-up form');
    expect(intro.textContent, 'intro text').toMatch(/El plan gratuito reúne tus tareas, tu calendario y tu presupuesto/);
    // The same verb as the "Dividir en pasos" button.
    expect(intro.textContent, 'intro text').toMatch(/dividir una tarea grande en pasos/);
    expect(before, 'the intro should come before the form').toBe(true);
  });
});
