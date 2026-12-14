/**
 * billingApi — typed calls to the billing, feedback and admin endpoints.
 * Every call carries the Clerk session token; the server decides entitlement.
 */
import { authHeaders } from '../../core/utils/authToken';
import { apiUrl } from '../../core/utils/apiUrl';

export type Currency = 'USD' | 'PEN';

export type CatalogPlan = {
  id: 'pro_monthly' | 'pro_yearly';
  interval: 'month' | 'year';
  prices: Record<Currency, number>;
  available: boolean;
};

export type CatalogPass = { id: string; days: number; currency: Currency; amountMinor: number; available: boolean };

export type Catalog = { trialDays: number; plans: CatalogPlan[]; passes: CatalogPass[] };

export type Entitlement = {
  plan: 'pro' | 'free';
  source: 'subscription' | 'gift' | 'trial' | null;
  expiresAt: string | null;
  renews: boolean;
  isAdmin?: boolean;
  trial: { eligible: boolean; endsAt: string | null };
  subscription: null | {
    provider: string;
    status: string;
    interval: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
  };
};

export class ApiRequestError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers = await authHeaders(init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined);
  const response = await fetch(apiUrl(path), {
    method: init.method ?? 'GET',
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = payload?.error ?? {};
    throw new ApiRequestError(response.status, error.code ?? 'HTTP_ERROR', error.message ?? `HTTP ${response.status}`);
  }
  return payload as T;
}

// Fallback so the pricing page still shows prices when the API is unreachable.
export const FALLBACK_CATALOG: Catalog = {
  trialDays: 7,
  plans: [
    { id: 'pro_monthly', interval: 'month', prices: { USD: 699, PEN: 1490 }, available: false },
    { id: 'pro_yearly', interval: 'year', prices: { USD: 4999, PEN: 9900 }, available: false },
  ],
  passes: [],
};

export const billingApi = {
  plans: () => request<Catalog>('/api/billing/plans'),
  entitlement: () => request<Entitlement>('/api/billing/entitlement'),
  /** The Cloudflare Worker's answer: Pro for admins and for a live grant that gives Pro (worker/src/entitlement.ts). */
  workerEntitlement: () => request<Entitlement>('/api/me/entitlement'),
  startTrial: () => request<Entitlement>('/api/billing/trial', { method: 'POST', body: {} }),
  checkout: (planId: CatalogPlan['id']) =>
    request<{ transactionId: string }>('/api/billing/checkout', { method: 'POST', body: { planId } }),
  passCheckout: (passId: string, returnUrl: string) =>
    request<{ url: string }>('/api/billing/pass-checkout', { method: 'POST', body: { passId, returnUrl } }),
  portal: () => request<{ url: string }>('/api/billing/portal', { method: 'POST', body: {} }),
};

export type FeedbackKind = 'bug' | 'idea' | 'question' | 'praise';
export type FeedbackStatus = 'new' | 'triaged' | 'in_progress' | 'fixed' | 'wont_fix' | 'duplicate';
export type Severity = 'blocker' | 'high' | 'medium' | 'low';

export type FeedbackInput = {
  kind: FeedbackKind;
  title: string;
  description: string;
  severity?: Severity | null;
  stepsToReproduce?: string;
  expected?: string;
  actual?: string;
  route?: string;
  context?: Record<string, unknown>;
};

export type FeedbackReport = FeedbackInput & {
  id: string;
  status: FeedbackStatus;
  userId?: string | null;
  adminNote?: string | null;
  createdAt: string;
  updatedAt: string;
};

export const feedbackApi = {
  submit: (input: FeedbackInput) => request<FeedbackReport>('/api/feedback', { method: 'POST', body: input }),
  mine: () => request<{ reports: FeedbackReport[] }>('/api/feedback/mine'),
};

export type Gift = {
  id: string;
  userId: string | null;
  email: string | null;
  startsAt: string;
  endsAt: string | null;
  reason: string;
  note: string | null;
  grantedBy: string;
  grantedAt: string;
  revokedAt: string | null;
  state: 'active' | 'scheduled' | 'ended' | 'revoked';
};

export type ProUser = Entitlement & { userId: string; email: string | null };

export type GiftRequest = { email?: string; userId?: string; days: number | null; reason: string; note?: string };

export type RoutineLimitRow = {
  variant: string;
  exposed: number;
  reached1Day: number;
  reached7Days: number;
  reached28Days: number;
  from7To28: number;
  limitReachedSessions: number;
  extraGiven: number;
  seePro: number;
  created: number;
  deleted: number;
};

export type AnalyticsSummary = {
  days: number;
  truncated: boolean;
  events: number;
  sessions: number;
  signedInSessions: number;
  totals: { name: string; events: number; sessions: number }[];
  funnel: { step: string; sessions: number }[];
  experiments: { experiment: string; variant: string; exposed: number; trials: number; checkouts: number; trialRate: number }[];
  /** The routine limit test per group (server/analytics/summarize.js); missing from servers older than it. */
  routineLimit?: RoutineLimitRow[];
  ads: { provider: string; placement: string; impressions: number; clicks: number; ctr: number }[];
  daily: { day: string; events: number; sessions: number }[];
};

export type HealthSummary = {
  days: number;
  truncated: boolean;
  sessions: number;
  vitals: { metric: string; samples: number; p75: number | null; good: number; poor: number }[];
  errors: { total: number; sessions: number; kinds: { kind: string; count: number }[] };
  crashFreeSessions: number | null;
};

/** An access grant on the Cloudflare Worker: who may sign in while sign-up is closed (worker/src/access.ts). */
export type AccessGrant = {
  id: string;
  who: string | null;
  kind: 'email' | 'subject';
  role: 'tester' | 'invited';
  note: string | null;
  createdAt: number;
  expiresAt: number | null;
  revokedAt: number | null;
  revokeReason: string | null;
  /** Whether the grant also gives Pro while it lasts. */
  pro: boolean;
  state: 'active' | 'expired' | 'revoked';
  accounts: number;
};
/** requestId: one per grant the admin means to make, so a double click or a retry makes one grant (PyArcana's idempotency). */
export type AccessGrantRequest = {
  email?: string;
  subject?: string;
  role: AccessGrant['role'];
  days: number | null;
  note?: string;
  pro?: boolean;
  requestId?: string;
};

export const adminApi = {
  /** Whether the person signed in may open the admin console (the Cloudflare Worker; the full server says it in the entitlement). */
  me: () => request<{ admin: boolean }>('/api/me/admin'),
  analytics: (days: number) => request<AnalyticsSummary>(`/api/admin/analytics?days=${days}`),
  health: (days: number) => request<HealthSummary>(`/api/admin/health?days=${days}`),
  proAccess: () => request<{ users: ProUser[]; gifts: Gift[] }>('/api/admin/pro-access'),
  grantGift: (gift: GiftRequest) => request<Gift>('/api/admin/gifts', { method: 'POST', body: gift }),
  revokeGift: (id: string) => request<Gift>(`/api/admin/gifts/${encodeURIComponent(id)}/revoke`, { method: 'POST', body: {} }),
  feedback: (filters: { status?: string; kind?: string } = {}) => {
    const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => Boolean(v)) as [string, string][]);
    const qs = query.toString();
    return request<{ reports: FeedbackReport[] }>(`/api/admin/feedback${qs ? `?${qs}` : ''}`);
  },
  accessGrants: (state: 'active' | 'expired' | 'revoked' | 'all' = 'active') =>
    request<{ state: string; grants: AccessGrant[] }>(`/api/admin/access?state=${state}`),
  grantAccess: (grant: AccessGrantRequest) => request<AccessGrant>('/api/admin/access', { method: 'POST', body: grant }),
  revokeAccess: (id: string, reason: string) =>
    request<AccessGrant>(`/api/admin/access/${encodeURIComponent(id)}/revoke`, { method: 'POST', body: { reason } }),
  triage: (id: string, patch: { status?: FeedbackStatus; adminNote?: string; severity?: Severity | null }) =>
    request<FeedbackReport>(`/api/admin/feedback/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch }),
};
