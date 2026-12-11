import React, { useEffect, useState } from 'react';
import { ClerkProvider } from '@clerk/clerk-react';
import { useTranslation } from 'react-i18next';
import { loadClerkLocalization, type ClerkLocalization } from './clerkLocalization';

type Props = { publishableKey: string; children: React.ReactNode };

/**
 * Clerk's card is 25rem wide and only shrinks with the whole window, not with the box it sits in. The sign-in and
 * sign-up pages give it less than the window (page margins plus their own padding), so on a phone-width screen the
 * card ran past its box and the form scrolled sideways (gylio.app at 500px wide, 2026-12-11). Sizing the card to
 * its box, up to the same 25rem, keeps it inside. Kept outside the component so Clerk sees one unchanged object.
 */
export const CARD_FITS_ITS_BOX = {
  elements: {
    rootBox: { width: '100%', maxWidth: '25rem' },
    cardBox: { width: '100%', maxWidth: '100%' },
  },
} as const;

/**
 * ClerkProvider in the person's language. It follows the language picker: Clerk applies a new `localization` to the
 * card already on screen, so switching language on the sign-in page changes the form too, with no reload.
 */
export function LocalizedClerkProvider({ publishableKey, children }: Props) {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const [localization, setLocalization] = useState<ClerkLocalization | undefined>(undefined);
  useEffect(() => {
    let current = true;
    loadClerkLocalization(language).then(
      // A slower fetch for a language the person has already left must not overwrite the newer choice.
      (words) => { if (current) setLocalization(words); },
      // Offline or a failed fetch: Clerk keeps its English, as before this existed.
      () => { if (current) setLocalization(undefined); },
    );
    return () => { current = false; };
  }, [language]);
  return (
    <ClerkProvider publishableKey={publishableKey} localization={localization} appearance={CARD_FITS_ITS_BOX}>
      {children}
    </ClerkProvider>
  );
}
