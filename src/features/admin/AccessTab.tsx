/**
 * AccessTab: who may sign in while sign-up is closed (the Cloudflare Worker's access grants, worker/src/access.ts).
 * After PyArcana's admin roles and grants: grant a tester or an invited user by email or sign-in id, for a length or
 * with no end, optionally with Pro while it lasts, and remove access with a reason. Each grant the admin means to make
 * carries one requestId, so a double click or a retry makes one grant; changing any field, or a grant that went
 * through, starts a new one. The Worker checks the admin on every call; this tab only shows the answers.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../core/context/ThemeContext';
import { adminApi, type AccessGrant } from '../billing/billingApi';

const DURATIONS = ['7', '30', '90', '365', 'none'] as const;
const ROLES: AccessGrant['role'][] = ['tester', 'invited'];
const FILTERS = ['active', 'expired', 'revoked', 'all'] as const;
type Filter = (typeof FILTERS)[number];

function useStyles() {
  const { theme } = useTheme();
  return {
    card: { padding: theme.spacing.lg, borderRadius: theme.shape.radiusLg, border: `1px solid ${theme.colors.border}`, background: theme.colors.surface, display: 'grid', gap: theme.spacing.sm } as React.CSSProperties,
    input: { minHeight: 44, padding: theme.spacing.sm, borderRadius: theme.shape.radiusMd, border: `1px solid ${theme.colors.borderStrong}`, background: theme.colors.background, color: theme.colors.text, font: 'inherit' } as React.CSSProperties,
    button: { minHeight: 44, padding: `0 ${theme.spacing.md}px`, borderRadius: theme.shape.radiusFull, border: 'none', background: theme.colors.primary, color: theme.colors.primaryForeground, fontWeight: 700, cursor: 'pointer' } as React.CSSProperties,
    quiet: { minHeight: 44, padding: `0 ${theme.spacing.md}px`, borderRadius: theme.shape.radiusFull, border: `1px solid ${theme.colors.border}`, background: 'transparent', color: theme.colors.text, cursor: 'pointer' } as React.CSSProperties,
    label: { display: 'grid', gap: 4, fontWeight: 600 } as React.CSSProperties,
    muted: { margin: 0, color: theme.colors.muted, fontSize: 14 } as React.CSSProperties,
  };
}

const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

function GrantForm({ onGranted }: { onGranted: () => void }) {
  const { t } = useTranslation();
  const styles = useStyles();
  const [target, setTarget] = useState('');
  const [role, setRole] = useState<AccessGrant['role']>('tester');
  const [duration, setDuration] = useState<(typeof DURATIONS)[number]>('30');
  const [note, setNote] = useState('');
  const [pro, setPro] = useState(false);
  // A new key whenever a field changes. A grant that goes through clears the form, which changes a field too.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the fields are the point: a new request for each new grant.
  const requestId = useMemo(() => crypto.randomUUID(), [target, role, duration, note, pro]);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !target.trim()) return;
    setBusy(true);
    const who = target.trim();
    try {
      await adminApi.grantAccess({
        ...(who.includes('@') ? { email: who } : { subject: who }),
        role,
        days: duration === 'none' ? null : Number(duration),
        ...(note.trim() ? { note: note.trim() } : {}),
        pro,
        requestId,
      });
      setResult({ ok: true, text: t(pro ? 'admin.access.grantedPro' : 'admin.access.granted') });
      setTarget('');
      setNote('');
      onGranted();
    } catch (error) {
      setResult({ ok: false, text: errorText(error, t('admin.error')) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 12 }}>
      <label style={styles.label}>
        {t('admin.access.target')}
        <input style={styles.input} value={target} onChange={(e) => setTarget(e.target.value)} required autoComplete="off" />
        <span style={{ ...styles.muted, fontWeight: 400 }}>{t('admin.access.targetHelp')}</span>
      </label>
      <label style={styles.label}>
        {t('admin.access.role')}
        <select style={styles.input} value={role} onChange={(e) => setRole(e.target.value as AccessGrant['role'])}>
          {ROLES.map((r) => <option key={r} value={r}>{t(`admin.access.roleOption.${r}`)}</option>)}
        </select>
      </label>
      <label style={styles.label}>
        {t('admin.access.duration')}
        <select style={styles.input} value={duration} onChange={(e) => setDuration(e.target.value as (typeof DURATIONS)[number])}>
          {DURATIONS.map((d) => <option key={d} value={d}>{t(`admin.access.durationOption.${d}`)}</option>)}
        </select>
      </label>
      <label style={styles.label}>
        {t('admin.access.note')}
        <input style={styles.input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      </label>
      <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', minHeight: 44, cursor: 'pointer' }}>
        <input type="checkbox" checked={pro} onChange={(e) => setPro(e.target.checked)} aria-describedby="admin-access-pro-help" style={{ width: 24, height: 24, margin: 0, flexShrink: 0 }} />
        <span style={{ display: 'grid', gap: 2 }}>
          <span style={{ fontWeight: 600 }}>{t('admin.access.pro')}</span>
          <span id="admin-access-pro-help" style={styles.muted}>{t('admin.access.proHelp')}</span>
        </span>
      </label>
      <button type="submit" style={styles.button} disabled={busy}>{t('admin.access.submit')}</button>
      {result && <p role={result.ok ? 'status' : 'alert'} style={{ margin: 0 }}>{result.text}</p>}
    </form>
  );
}

function GrantRow({ grant, onRevoked }: { grant: AccessGrant; onRevoked: () => void }) {
  const { t, i18n } = useTranslation();
  const styles = useStyles();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const end = grant.expiresAt ? t('admin.access.expires', { date: new Date(grant.expiresAt).toLocaleDateString(i18n.language) }) : t('admin.access.noEnd');

  const revoke = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reason.trim()) return;
    try {
      await adminApi.revokeAccess(grant.id, reason.trim());
      onRevoked();
    } catch (err) {
      setError(errorText(err, t('admin.error')));
    }
  };

  return (
    <li style={{ display: 'grid', gap: 6, paddingBlock: 8 }}>
      <strong>{grant.who}</strong>
      <span style={styles.muted}>
        {t(`admin.access.roleOption.${grant.role}`)}{grant.pro ? ` · ${t('admin.access.proBadge')}` : ''} · {t(`admin.access.stateOption.${grant.state}`)} · {end} · {t('admin.access.accounts', { count: grant.accounts })}
      </span>
      {grant.note && <span style={styles.muted}>{grant.note}</span>}
      {grant.state === 'revoked' && grant.revokeReason && <span style={styles.muted}>{t('admin.access.revoked', { reason: grant.revokeReason })}</span>}
      {grant.state === 'active' && (
        <form onSubmit={revoke} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input aria-label={t('admin.access.revokeReason')} placeholder={t('admin.access.revokeReason')} style={{ ...styles.input, flex: 1 }} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} required />
          <button type="submit" style={styles.quiet}>{t('admin.access.revoke')}</button>
        </form>
      )}
      {error && <p role="alert" style={{ margin: 0 }}>{error}</p>}
    </li>
  );
}

export default function AccessTab() {
  const { t } = useTranslation();
  const styles = useStyles();
  const [filter, setFilter] = useState<Filter>('active');
  const [grants, setGrants] = useState<AccessGrant[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    adminApi.accessGrants(filter).then(
      (answer) => { setGrants(answer.grants); setError(null); },
      (err) => setError(errorText(err, t('admin.error'))),
    );
  }, [filter, t]);
  useEffect(load, [load]);

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <p style={styles.muted}>{t('admin.access.intro')}</p>
      <section style={styles.card} aria-labelledby="admin-access-form">
        <h2 id="admin-access-form" style={{ margin: 0 }}>{t('admin.access.heading')}</h2>
        <GrantForm onGranted={load} />
      </section>
      <section style={styles.card} aria-labelledby="admin-access-list">
        <h2 id="admin-access-list" style={{ margin: 0 }}>{t('admin.access.listHeading')}</h2>
        <label style={styles.label}>
          {t('admin.access.filter')}
          <select style={styles.input} value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
            {FILTERS.map((f) => <option key={f} value={f}>{t(`admin.access.stateOption.${f}`)}</option>)}
          </select>
        </label>
        {error && <p role="alert" style={{ margin: 0 }}>{error}</p>}
        {grants && grants.length === 0 && <p style={styles.muted}>{t('admin.access.empty')}</p>}
        {grants && grants.length > 0 && (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{grants.map((g) => <GrantRow key={g.id} grant={g} onRevoked={load} />)}</ul>
        )}
      </section>
    </div>
  );
}
