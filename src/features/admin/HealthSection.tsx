/**
 * HealthSection — Core Web Vitals and uncaught errors from real devices (the `web_vital` and `client_error`
 * events the app sends). A vital is read at its 75th percentile, the figure Google's thresholds are judged at.
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../core/context/ThemeContext';
import { adminApi, type HealthSummary } from '../billing/billingApi';

const pct = (x: number, locale: string) => new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(x);

export function HealthSection({ days }: { days: number }) {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const [data, setData] = useState<HealthSummary | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    Promise.resolve()
      .then(() => adminApi.health(days))
      .then(setData)
      .catch(() => setFailed(true));
  }, [days]);

  const k = (key: string, options?: Record<string, unknown>) => t(`admin.analytics.${key}`, options);
  const cell: React.CSSProperties = { padding: '6px 8px', borderBottom: `1px solid ${theme.colors.border}`, textAlign: 'left' };
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 3 });
  const measured = data?.vitals.filter((v) => v.samples > 0) ?? [];

  return (
    <section aria-labelledby="health-heading" style={{ display: 'grid', gap: 8 }}>
      <h3 id="health-heading" style={{ margin: 0 }}>{k('healthHeading')}</h3>
      {failed && <p role="alert">{k('healthError')}</p>}
      {data && (
        <>
          {measured.length ? (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums' }}>
                <thead><tr>{['vital', 'samples', 'p75', 'goodShare', 'poorShare'].map((h) => <th key={h} scope="col" style={cell}>{k(h)}</th>)}</tr></thead>
                <tbody>
                  {measured.map((v) => (
                    <tr key={v.metric}>
                      <th scope="row" style={cell}>{v.metric}</th>
                      <td style={cell}>{number.format(v.samples)}</td>
                      <td style={cell}>{v.p75 === null ? '—' : number.format(v.p75)}</td>
                      <td style={cell}>{pct(v.good, i18n.language)}</td>
                      <td style={cell}>{pct(v.poor, i18n.language)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p>{k('noVitals')}</p>}
          {data.crashFreeSessions !== null && <p role="status" style={{ margin: 0 }}>{k('crashFree', { value: pct(data.crashFreeSessions, i18n.language) })}</p>}
          {data.errors.kinds.length ? (
            <ul aria-label={k('errorsHeading')} style={{ margin: 0 }}>
              {data.errors.kinds.map((e) => <li key={e.kind}>{e.kind}: {number.format(e.count)}</li>)}
            </ul>
          ) : <p>{k('noErrors')}</p>}
          <p style={{ margin: 0, fontSize: '0.8125rem' }}>{k('healthNote')}</p>
        </>
      )}
    </section>
  );
}

export default HealthSection;
