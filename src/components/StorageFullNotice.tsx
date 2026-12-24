import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../core/context/ThemeContext';
import { onSaveFailed, onSaveRecovered } from '../core/dataEvents';
import { flushUnsaved } from '../core/device/localDatabase';

/** A full device used to lose changes without a word. This stays until the database can be stored again. */
export default function StorageFullNotice() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [full, setFull] = useState(false);

  useEffect(() => {
    const stopFailed = onSaveFailed(() => setFull(true));
    const stopRecovered = onSaveRecovered(() => setFull(false));
    // A write may have failed before this screen was up.
    setFull(!flushUnsaved());
    return () => {
      stopFailed();
      stopRecovered();
    };
  }, []);

  if (!full) return null;
  return (
    <div
      role="alert"
      style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.sm, padding: theme.spacing.md, marginBottom: theme.spacing.md, borderRadius: theme.shape.radiusLg, border: `2px solid ${theme.colors.errorStrong}`, background: theme.colors.surface, color: theme.colors.text }}
    >
      <span style={{ flex: '1 1 240px' }}>{t('storageFull.message')}</span>
      <button
        type="button"
        onClick={() => setFull(!flushUnsaved())}
        style={{ minHeight: 44, padding: `0 ${theme.spacing.md}px`, borderRadius: theme.shape.radiusMd, border: `1px solid ${theme.colors.primary}`, background: 'transparent', color: theme.colors.primary, cursor: 'pointer' }}
      >
        {t('storageFull.retry')}
      </button>
    </div>
  );
}
