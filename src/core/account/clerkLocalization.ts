/**
 * The words inside Clerk's sign-in and sign-up cards. Clerk draws those cards itself, so the app's own catalogs do
 * not reach them: without this, a person who picked Español (Perú) read the rest of the page in Spanish and the form
 * in English (seen on gylio.app/sign-in and /sign-up, 2026-12-11).
 *
 * Clerk ships no es-PE catalog. es-MX is Latin American Spanish and uses "tú", as the app's es-PE catalog does
 * (es-ES uses "vosotros" in places, which reads as Spain in Lima).
 *
 * The catalog is about 60 kB, so it is fetched only for Spanish: English readers download nothing more, and the
 * first-load budget (scripts/check-bundle-size.mjs) does not move. Until it arrives, or if it cannot be fetched
 * (offline), Clerk shows its own English, which is what it showed before.
 */
import type { esMX } from '@clerk/localizations/es-MX';

export type ClerkLocalization = typeof esMX;

export const wantsSpanishClerk = (language: string | undefined): boolean =>
  Boolean(language?.toLowerCase().startsWith('es'));

/** Clerk's own words for an app language; undefined keeps Clerk's built-in English. */
export async function loadClerkLocalization(language: string | undefined): Promise<ClerkLocalization | undefined> {
  if (!wantsSpanishClerk(language)) return undefined;
  const catalog = await import('@clerk/localizations/es-MX');
  return catalog.esMX;
}
