import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../core/context/ThemeContext';
import { storageIsTemporary } from '../../core/utils/storageFallback';

/**
 * Shown over the app, in the artifact build only, until the person accepts it: every way this version is more limited
 * than the website, listed before anything is entered. There is no way to dismiss it without accepting (no Escape, no
 * click outside), and it appears on every open, because what is stored here may not last.
 */
export default function ArtifactNotice({ temporaryStorage = storageIsTemporary() }: { temporaryStorage?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme().theme;
  const [accepted, setAccepted] = useState(false);
  const accept = useRef<HTMLButtonElement>(null);
  useEffect(() => { accept.current?.focus(); }, []);
  if (accepted) return null;

  const rows = [
    temporaryStorage ? 'shell.artifactNoticeStorageTemp' : 'shell.artifactNoticeStorageKept',
    'shell.artifactNoticeNoAccount',
    'shell.artifactNoticeNoPayments',
    'shell.artifactNoticeNoLinks',
  ];
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(20,20,30,0.6)', display: 'grid', placeItems: 'center', padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-labelledby="artifact-notice-title" style={{ background: colors.surfaceElevated, color: colors.text, maxWidth: 520, width: '100%', borderRadius: 12, padding: 24, lineHeight: 1.5 }}>
        <h2 id="artifact-notice-title" style={{ marginTop: 0 }}>{t('shell.artifactNoticeTitle')}</h2>
        <p>{t('shell.artifactNoticeIntro')}</p>
        <ul>{rows.map((key) => <li key={key}>{t(key)}</li>)}</ul>
        <p>{t('shell.artifactNoticeWebsite')}</p>
        <button ref={accept} type="button" onClick={() => setAccepted(true)} style={{ padding: '12px 16px', fontSize: 16, minHeight: 44 }}>
          {t('shell.artifactNoticeAccept')}
        </button>
      </div>
    </div>
  );
}
