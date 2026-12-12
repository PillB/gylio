import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = { userId: 'user_a' as string | null };
vi.mock('../../core/context/AuthContext', () => ({ useAppAuth: () => auth }));
const entitlement = vi.fn();
const workerEntitlement = vi.fn();
vi.mock('./billingApi', () => ({ billingApi: { entitlement: () => entitlement(), workerEntitlement: () => workerEntitlement() } }));

import { EntitlementProvider, useEntitlement } from './EntitlementContext';

let seen: ReturnType<typeof useEntitlement> | null = null;
function Probe() {
  seen = useEntitlement();
  return null;
}
const mount = async () => {
  render(<EntitlementProvider><Probe /></EntitlementProvider>);
  await act(async () => undefined);
};
const focusTab = async () => act(async () => { window.dispatchEvent(new Event('focus')); });

beforeEach(() => {
  localStorage.clear();
  auth.userId = 'user_a';
  seen = null;
  entitlement.mockReset();
  entitlement.mockResolvedValue({ plan: 'pro', source: 'gift', expiresAt: null, renews: false, trial: { eligible: false, endsAt: null }, subscription: null });
  workerEntitlement.mockReset();
  workerEntitlement.mockResolvedValue({ plan: 'pro', source: 'gift', expiresAt: null, renews: false, isAdmin: false, trial: { eligible: false, endsAt: null }, subscription: null });
  vi.stubEnv('VITE_SYNC_ENABLED', 'false');
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('EntitlementProvider', () => {
  it('never asks in a build with neither the billing server nor the Worker, not even when the tab regains focus', async () => {
    vi.stubEnv('VITE_BILLING_ENABLED', 'false');
    await mount();
    await focusTab();
    await focusTab();
    expect(entitlement).not.toHaveBeenCalled();
    expect(seen?.entitlement).toBeNull();
    expect(await seen?.refresh()).toBeNull();
    expect(entitlement).not.toHaveBeenCalled();
    expect(workerEntitlement).not.toHaveBeenCalled();
  });

  it('still honours a Pro answer saved on this device, until it would have expired', async () => {
    vi.stubEnv('VITE_BILLING_ENABLED', 'false');
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    localStorage.setItem('gylio:entitlement:v1', JSON.stringify({ userId: 'user_a', plan: 'pro', expiresAt: tomorrow, source: 'gift' }));
    await mount();
    expect(seen?.entitlement?.plan).toBe('pro');
    expect(entitlement).not.toHaveBeenCalled();
  });

  it('asks on start and on every focus when the build has the server', async () => {
    vi.stubEnv('VITE_BILLING_ENABLED', 'true');
    await mount();
    expect(entitlement).toHaveBeenCalledTimes(1);
    await focusTab();
    expect(entitlement).toHaveBeenCalledTimes(2);
    expect(seen?.entitlement?.plan).toBe('pro');
  });

  it('asks the Worker in the Cloudflare build, and never the billing server', async () => {
    vi.stubEnv('VITE_BILLING_ENABLED', 'false');
    vi.stubEnv('VITE_SYNC_ENABLED', 'true');
    await mount();
    expect(workerEntitlement).toHaveBeenCalledTimes(1);
    expect(entitlement).not.toHaveBeenCalled();
    expect(seen?.entitlement?.plan).toBe('pro');
    expect(JSON.parse(localStorage.getItem('gylio:entitlement:v1')!)).toMatchObject({ userId: 'user_a', plan: 'pro', source: 'gift' });
  });

  it('asks the Worker again on focus only after ten minutes, to spare its requests', async () => {
    vi.stubEnv('VITE_BILLING_ENABLED', 'false');
    vi.stubEnv('VITE_SYNC_ENABLED', 'true');
    let now = Date.UTC(2026, 11, 12, 3);
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    await mount();
    expect(workerEntitlement).toHaveBeenCalledTimes(1);
    now += 9 * 60_000;
    await focusTab();
    expect(workerEntitlement).toHaveBeenCalledTimes(1);
    now += 60_000;
    await focusTab();
    expect(workerEntitlement).toHaveBeenCalledTimes(2);
    await focusTab();
    expect(workerEntitlement).toHaveBeenCalledTimes(2);
  });

  it('asks the billing server, never the Worker, in a build that has both', async () => {
    vi.stubEnv('VITE_BILLING_ENABLED', 'true');
    vi.stubEnv('VITE_SYNC_ENABLED', 'true');
    await mount();
    await focusTab();
    expect(entitlement).toHaveBeenCalledTimes(2);
    expect(workerEntitlement).not.toHaveBeenCalled();
  });
  it('drops Pro saved on this device when the Worker says the access has ended, but keeps it through an outage', async () => {
    vi.stubEnv('VITE_BILLING_ENABLED', 'false');
    vi.stubEnv('VITE_SYNC_ENABLED', 'true');
    localStorage.setItem('gylio:entitlement:v1', JSON.stringify({ userId: 'user_a', plan: 'pro', expiresAt: null, source: 'gift' }));
    workerEntitlement.mockRejectedValue(Object.assign(new Error('offline'), { code: 'HTTP_ERROR', status: 502 }));
    await mount();
    expect(seen?.entitlement?.plan).toBe('pro');
    workerEntitlement.mockRejectedValue(Object.assign(new Error('Your access has ended'), { code: 'ACCESS_ENDED', status: 403 }));
    await act(async () => { await seen?.refresh(); });
    expect(seen?.entitlement?.plan).toBe('free');
    expect(JSON.parse(localStorage.getItem('gylio:entitlement:v1')!).plan).toBe('free');
  });
});
