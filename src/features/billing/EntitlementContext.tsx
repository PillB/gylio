/**
 * EntitlementContext — the server's answer to "does this person have Pro?".
 *
 * The last answer is cached (plan and expiry only, no personal data) so Pro
 * keeps working offline until the moment it would have expired, and so the UI
 * does not flash the free tier on every load. Two builds ask: the one with the
 * legacy billing server (serverFeatures.ts) asks /api/billing/entitlement, and
 * the Cloudflare build (sync/flag.ts) asks the Worker's /api/me/entitlement,
 * where Pro comes from an admin's grant (worker/src/entitlement.ts). Any other
 * build never asks: it would only spend requests on an address that cannot
 * answer, on every focus of the tab.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAppAuth } from '../../core/context/AuthContext';
import { serverFeaturesEnabled } from '../../core/utils/serverFeatures';
import { syncEnabled } from '../../core/sync/flag';
import { billingApi, type Entitlement } from './billingApi';

const CACHE_KEY = 'gylio:entitlement:v1';

type Source = 'server' | 'worker';
/** Which address can answer in this build, if any. */
const sourceOf = (): Source | null => (serverFeaturesEnabled() ? 'server' : syncEnabled() ? 'worker' : null);
const ask = (source: Source) => (source === 'server' ? billingApi.entitlement() : billingApi.workerEntitlement());
// A focus of the tab asks again at once on the billing server, and on the Worker at most every ten minutes: the
// Worker's plan counts every request, and a grant rarely changes while the tab is open.
const FOCUS_GAP_MS: Record<Source, number> = { server: 0, worker: 10 * 60_000 };

// The Worker's sign-in gate answers these when it has ended or never granted this person's access. They are
// the Worker's final word, not an outage: drop any Pro saved on this device, or a revoked endless grant would
// keep Pro unlocked here for good.
const DENIED = new Set(['ACCESS_ENDED', 'ACCOUNT_DELETED', 'SIGNUP_CLOSED']);
const isDenied = (err: unknown) => typeof err === 'object' && err !== null && DENIED.has(String((err as { code?: unknown }).code));
const FREE: Entitlement = { plan: 'free', source: null, expiresAt: null, renews: false, isAdmin: false, trial: { eligible: false, endsAt: null }, subscription: null };

type CachedEntitlement = { userId: string; plan: Entitlement['plan']; expiresAt: string | null; source: Entitlement['source']; renews?: boolean };

type EntitlementState = {
  entitlement: Entitlement | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<Entitlement | null>;
  setEntitlement: (next: Entitlement) => void;
};

const EntitlementCtx = createContext<EntitlementState>({
  entitlement: null,
  loading: false,
  error: null,
  refresh: async () => null,
  setEntitlement: () => undefined,
});

function readCache(userId: string, nowMs: number): Entitlement | null {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') as CachedEntitlement | null;
    if (!cached || cached.userId !== userId) return null;
    const stillValid = cached.plan === 'pro' && (cached.expiresAt === null || Date.parse(cached.expiresAt) > nowMs);
    return {
      plan: stillValid ? 'pro' : 'free',
      source: stillValid ? cached.source : null,
      expiresAt: cached.expiresAt,
      renews: stillValid ? Boolean(cached.renews) : false,
      trial: { eligible: false, endsAt: null },
      subscription: null,
    };
  } catch {
    return null;
  }
}

function writeCache(userId: string, entitlement: Entitlement) {
  try {
    const cached: CachedEntitlement = { userId, plan: entitlement.plan, expiresAt: entitlement.expiresAt, source: entitlement.source, renews: entitlement.renews };
    localStorage.setItem(CACHE_KEY, JSON.stringify(cached));
  } catch {
    // Storage blocked (private mode): the live answer still works.
  }
}

export function EntitlementProvider({ children }: { children: ReactNode }) {
  const { userId } = useAppAuth();
  const [entitlement, setEntitlementState] = useState<Entitlement | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setEntitlement = useCallback((next: Entitlement) => {
    // Some answers (e.g. starting a trial) may not repeat isAdmin: keep the last known value.
    setEntitlementState((prev) => (next.isAdmin === undefined && prev?.isAdmin !== undefined ? { ...next, isAdmin: prev.isAdmin } : next));
    if (userId) writeCache(userId, next);
  }, [userId]);

  const lastAsked = useRef(0);

  const refresh = useCallback(async () => {
    const source = sourceOf();
    if (!userId || !source) return null;
    setLoading(true);
    lastAsked.current = Date.now();
    try {
      const next = await ask(source);
      setEntitlement(next);
      setError(null);
      return next;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'unknown');
      if (!isDenied(err)) return null;
      setEntitlement(FREE);
      return FREE;
    } finally {
      setLoading(false);
    }
  }, [userId, setEntitlement]);

  useEffect(() => {
    if (!userId) {
      setEntitlementState(null);
      return;
    }
    setEntitlementState(readCache(userId, Date.now()));
    const source = sourceOf();
    if (!source) return undefined;
    void refresh();
    // Pick up purchases and gifts made on another device when the tab regains focus.
    const onFocus = () => {
      if (Date.now() - lastAsked.current >= FOCUS_GAP_MS[source]) void refresh();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [userId, refresh]);

  const value = useMemo(
    () => ({ entitlement, loading, error, refresh, setEntitlement }),
    [entitlement, loading, error, refresh, setEntitlement]
  );
  return <EntitlementCtx.Provider value={value}>{children}</EntitlementCtx.Provider>;
}

export const useEntitlement = () => useContext(EntitlementCtx);
