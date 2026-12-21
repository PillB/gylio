import type { ACCESS_GRANT_KEYS, ANALYTICS_KEYS, HEALTH_KEYS } from './adminContract';
import type { AccessGrant, AnalyticsSummary, HealthSummary } from './billingApi';

// Compile-time only: each line fails to compile when a list and its type name different fields, in either direction.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
export type AccessGrantMatches = Same<(typeof ACCESS_GRANT_KEYS)[number], keyof AccessGrant>;
export type AnalyticsMatches = Same<(typeof ANALYTICS_KEYS)[number], Exclude<keyof AnalyticsSummary, 'routineLimit'>>;
export type HealthMatches = Same<(typeof HEALTH_KEYS)[number], keyof HealthSummary>;
export const contractHolds: [AccessGrantMatches, AnalyticsMatches, HealthMatches] = [true, true, true];
