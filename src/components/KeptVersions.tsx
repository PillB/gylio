import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../core/context/ThemeContext';
import { useSync } from '../core/sync/SyncContext';
import type { KeptVersion } from '../core/sync/types';

/** The fields a person would recognise a record by, in the order they read best. */
const SHOWN = ['plannedDate', 'startDate', 'categoryName', 'amount', 'date', 'note', 'balance', 'month'] as const;
const NAMES = ['title', 'name'] as const;

const text = (value: unknown): string => (typeof value === 'string' || typeof value === 'number' ? String(value) : '');

const DATE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/;

/** Stored dates ("2026-12-24", "2026-12-24T09:00") as the person's language writes them. */
export const readable = (value: string, language: string): string => {
  const match = DATE.exec(value);
  if (!match) return value;
  const [, year, month, day, hour, minute] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day), Number(hour ?? 0), Number(minute ?? 0));
  return hour ? date.toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' }) : date.toLocaleDateString(language, { dateStyle: 'medium' });
};

export const describeKept = (kept: KeptVersion) => {
  const data: Record<string, unknown> = kept.data ?? {};
  const name = NAMES.map((key) => text(data[key])).find(Boolean) ?? '';
  const facts = SHOWN.map((key) => text(data[key])).filter(Boolean);
  return { name, facts, status: kept.entity === 'tasks' ? (data.status === 'completed' ? 'done' : 'notDone') : null };
};

function Version({ kept, onDiscard }: { kept: KeptVersion; onDiscard: () => void }) {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const { name, facts, status } = describeKept(kept);
  const shownName = name || t('sync.earlier.unnamed');
  const shown = facts.map((fact) => readable(fact, i18n.language));
  const parts = status ? [t(`sync.earlier.${status}`), ...shown] : shown;
  return (
    <li style={{ display: 'grid', gap: 4, padding: theme.spacing.sm, border: `1px solid ${theme.colors.border}`, borderRadius: theme.shape.radiusMd }}>
      <strong style={{ overflowWrap: 'anywhere' }}>{shownName}</strong>
      {parts.length > 0 && <span style={{ overflowWrap: 'anywhere' }}>{parts.join(' · ')}</span>}
      <span style={{ color: theme.colors.muted }}>{t('sync.earlier.changed', { time: new Date(kept.localUpdatedAt).toLocaleString(i18n.language) })}</span>
      <button
        type="button"
        onClick={onDiscard}
        aria-label={t('sync.earlier.discardNamed', { name: shownName })}
        style={{ justifySelf: 'start', minHeight: 44, minWidth: 44, padding: `0 ${theme.spacing.md}px`, borderRadius: theme.shape.radiusMd, border: `1px solid ${theme.colors.border}`, background: 'transparent', color: theme.colors.text, cursor: 'pointer' }}
      >
        {t('sync.earlier.discard')}
      </button>
    </li>
  );
}

/** The versions a conflict set aside. Without this the app said it had kept them, and there was no way to read them. */
export default function KeptVersions({ count }: { count: number }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { listKept, discardKept } = useSync();
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<KeptVersion[]>([]);
  const toggle = useRef<HTMLButtonElement>(null);

  // The row holding the pressed button goes away: keyboard focus returns to the list's own button, or to the card's
  // heading when this was the last one and the list goes too. Never back to the top of the page.
  const discard = (kept: KeptVersion) => {
    const heading = toggle.current?.closest('section')?.querySelector<HTMLElement>('h3');
    (count > 1 ? toggle.current : heading)?.focus();
    void discardKept(kept.key, kept.keptAt).catch(() => undefined);
  };

  useEffect(() => {
    if (!open) return undefined;
    let current = true;
    listKept().then((list) => current && setVersions(list)).catch(() => undefined);
    return () => {
      current = false;
    };
  }, [open, count, listKept]);

  return (
    <div style={{ display: 'grid', gap: theme.spacing.sm, fontSize: 14, color: theme.colors.text }}>
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        style={{ justifySelf: 'start', minHeight: 44, padding: 0, border: 'none', background: 'transparent', color: theme.colors.primary, textDecoration: 'underline', cursor: 'pointer', fontSize: 14 }}
      >
        {t(open ? 'sync.earlier.hide' : 'sync.earlier.show')}
      </button>
      {open && (
        <>
          <p style={{ margin: 0 }}>{t('sync.earlier.intro')}</p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: theme.spacing.sm }}>
            {versions.map((kept) => (
              <Version key={`${kept.key}:${kept.keptAt}`} kept={kept} onDiscard={() => discard(kept)} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
