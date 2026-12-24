import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { I18nextProvider } from 'react-i18next';
import i18n, { ready as languageReady } from '../../i18n/i18n.js';
import { ThemeProvider } from '../../core/context/ThemeContext';
import ArtifactNotice from './ArtifactNotice';

beforeAll(() => languageReady);
afterEach(cleanup);

const open = (temporaryStorage: boolean) =>
  render(<I18nextProvider i18n={i18n}><ThemeProvider><ArtifactNotice temporaryStorage={temporaryStorage} /></ThemeProvider></I18nextProvider>);

describe('ArtifactNotice', () => {
  it('says first, in a focused modal dialog, that nothing is saved when storage is temporary', async () => {
    open(true);
    const dialog = await screen.findByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.textContent).toContain('Nothing is saved on this device');
    expect(dialog.textContent).toMatch(/No account and no sync/);
    expect(dialog.textContent).toMatch(/No plans or payments/);
    // Focus moves in an effect, which can run a moment after the dialog is in the page when the machine is busy.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button')));
  });

  it('does not claim data is lost when storage works', async () => {
    open(false);
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).not.toContain('Nothing is saved');
    expect(dialog.textContent).toContain('saved in this app');
  });

  it('stays until accepted: Escape does not close it, the button does', async () => {
    open(true);
    await screen.findByRole('dialog');
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeNull();
    fireEvent.click(screen.getByRole('button'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
