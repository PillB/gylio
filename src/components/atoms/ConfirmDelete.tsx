import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../core/context/ThemeContext';

type Props = {
  /** Read out with the Delete button, so "Delete" is not repeated with no context. */
  label: string;
  question: string;
  onDelete: () => Promise<unknown>;
  /** Looks of the Delete, Yes and Cancel buttons, to match the card they sit in. */
  styles: { delete: React.CSSProperties; yes: React.CSSProperties; cancel: React.CSSProperties };
};

/**
 * Delete needs a second, explicit "Yes" so a stray tap never loses anything. Asked in the page rather than with
 * window.confirm, which some installed apps and browsers block or answer by themselves. Cancel has focus, so a
 * second Enter does not delete.
 */
const ConfirmDelete: React.FC<Props> = ({ label, question, onDelete, styles }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [confirming, setConfirming] = useState(false);
  const wasConfirming = useRef(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const remove = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming) cancel.current?.focus();
    else if (wasConfirming.current) remove.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  if (!confirming) {
    return (
      <button ref={remove} type="button" onClick={() => setConfirming(true)} aria-label={label} style={styles.delete}>
        {t('deleteLabel')}
      </button>
    );
  }
  return (
    <>
      <span style={{ alignSelf: 'center', color: theme.colors.text, fontSize: '0.9rem', overflowWrap: 'anywhere' }}>{question}</span>
      <button type="button" onClick={() => onDelete().finally(() => setConfirming(false))} style={styles.yes}>
        {t('yesLabel')}
      </button>
      <button ref={cancel} type="button" onClick={() => setConfirming(false)} style={styles.cancel}>
        {t('cancelLabel')}
      </button>
    </>
  );
};

export default ConfirmDelete;
