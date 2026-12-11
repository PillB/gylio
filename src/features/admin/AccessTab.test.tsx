/** The sign-in access tab with the real English catalogue: what it sends to the Worker, and what it shows. */
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ready as languageReady } from '../../i18n/i18n.js';
import type { AccessGrant } from '../billing/billingApi';

beforeAll(() => languageReady);

vi.mock('../../core/context/ThemeContext', async () => {
  const { themes } = await import('../../core/themes');
  return { useTheme: () => ({ theme: themes.light }) };
});

const grantFixture = (patch: Partial<AccessGrant> = {}): AccessGrant => ({
  id: 'g1', who: 'user_2abc', kind: 'subject', role: 'tester', note: 'beta round 1', createdAt: 1, expiresAt: null,
  revokedAt: null, revokeReason: null, state: 'active', accounts: 1, ...patch,
});
const api = vi.hoisted(() => ({
  accessGrants: vi.fn(async (): Promise<{ state: string; grants: AccessGrant[] }> => ({ state: 'active', grants: [] })),
  grantAccess: vi.fn(async () => ({})),
  revokeAccess: vi.fn(async () => ({})),
}));
vi.mock('../billing/billingApi', () => ({ adminApi: api }));

import AccessTab from './AccessTab';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const fill = (label: string, value: string, exact = false) => fireEvent.change(screen.getByLabelText(label, { exact }), { target: { value } });

describe('sign-in access', () => {
  it('grants a sign-in id as a subject, for 30 days by default', async () => {
    render(<AccessTab />);
    fill('Email or sign-in id', ' user_2xyz ');
    fireEvent.click(screen.getByRole('button', { name: 'Give access' }));
    await waitFor(() => expect(api.grantAccess).toHaveBeenCalledWith({ subject: 'user_2xyz', role: 'tester', days: 30 }));
    expect(await screen.findByText('Done. That person can sign in now.')).toBeTruthy();
    expect(api.accessGrants).toHaveBeenCalledTimes(2);
  });

  it('grants an address as an email, as an invited user with no end and a note', async () => {
    render(<AccessTab />);
    fill('Email or sign-in id', 'ana@example.org');
    fill('Role', 'invited');
    fill('Length', 'none');
    fill('Private note', 'family');
    fireEvent.click(screen.getByRole('button', { name: 'Give access' }));
    await waitFor(() => expect(api.grantAccess).toHaveBeenCalledWith({ email: 'ana@example.org', role: 'invited', days: null, note: 'family' }));
  });

  it("shows the Worker's refusal in words", async () => {
    api.grantAccess.mockRejectedValueOnce(new Error('subject must be a sign-in id such as user_2abc'));
    render(<AccessTab />);
    fill('Email or sign-in id', 'x');
    fireEvent.click(screen.getByRole('button', { name: 'Give access' }));
    expect((await screen.findByRole('alert')).textContent).toBe('subject must be a sign-in id such as user_2abc');
  });

  it('lists who has access with role, state, end and accounts, and removes access with the reason given', async () => {
    api.accessGrants.mockResolvedValue({ state: 'active', grants: [grantFixture()] });
    render(<AccessTab />);
    expect(await screen.findByText('user_2abc')).toBeTruthy();
    expect(screen.getByText('Tester · Active · No end date · 1 account signed in with it')).toBeTruthy();
    fill('Reason for removing access', 'round finished');
    fireEvent.click(screen.getByRole('button', { name: 'Remove access' }));
    await waitFor(() => expect(api.revokeAccess).toHaveBeenCalledWith('g1', 'round finished'));
  });

  it('asks the Worker for the state picked, and offers no remove button on a revoked grant', async () => {
    api.accessGrants.mockResolvedValue({ state: 'revoked', grants: [grantFixture({ state: 'revoked', revokedAt: 2, revokeReason: 'left the team' })] });
    render(<AccessTab />);
    fill('Show', 'revoked', true);
    await waitFor(() => expect(api.accessGrants).toHaveBeenLastCalledWith('revoked'));
    expect(await screen.findByText('Removed: left the team')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove access' })).toBeNull();
  });
});
