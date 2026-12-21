import React from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../core/context/ThemeContext';

/**
 * What GYLIO is, in two sentences, above the sign-in and sign-up forms. A visitor who opens gylio.app without an
 * account lands on one of these forms, and the form alone does not say what the app does.
 */
export default function AccountIntro() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  return (
    <p style={{ margin: 0, maxWidth: 440, textAlign: 'center', color: theme.colors.muted }}>
      {t('shell.accountIntro')}
    </p>
  );
}
