/**
 * The columns the admin dashboard reads from analytics_events, with each event's props cut down in SQL to the keys
 * that summarize.ts and health.ts look at for that event name. Every other event comes back with no props.
 *
 * Why: the dashboard reads up to 50,000 events. Stored props allow 20 keys of up to 100 characters, so whole props
 * could reach about 125 MB, past D1's 50 MB result limit and the Worker's 128 MB memory. With at most three kept
 * keys per event a row is usually under 600 bytes. A value full of control characters is escaped in JSON (\u0001 is six
 * bytes for one character), so a hostile row could still reach about 2 KB; the dashboard therefore reads in pages
 * (index.ts), and a page of 5,000 such rows is about 10 MB.
 *
 * `props -> '$.key'` returns the value as JSON text (so `true` stays a boolean and "7" stays a string), and
 * json_object(..., json(...)) puts it back unchanged. A missing key comes back as null and is dropped here; stored
 * props never hold null (analytics.ts keeps only strings, finite numbers and booleans), so dropping is exact.
 *
 * The test in test/analyticsQuery.test.ts stores random events and checks the dashboard against summarize() and
 * healthSummary() run on the full events, so a key the summaries start reading must be added here or it fails.
 */
import type { SummaryEvent } from './summarize';

export const KEPT_PROPS: Record<string, readonly string[]> = {
  experiment_exposure: ['experiment', 'variant'],
  routine_days: ['variant', 'days'],
  routine_limit: ['variant', 'step'],
  routine_created: ['variant'],
  routine_deleted: ['variant'],
  ad_impression: ['provider', 'placement'],
  ad_click: ['provider', 'placement'],
  web_vital: ['metric', 'value', 'rating'],
  client_error: ['kind'],
};

// Names and keys are the fixed identifiers above, never input, so building the CASE from them is safe.
const IDENTIFIER = /^[a-z][a-z0-9_]*$/;
const keptProps = Object.entries(KEPT_PROPS)
  .map(([name, keys]) => {
    if (!IDENTIFIER.test(name) || !keys.every((key) => IDENTIFIER.test(key))) throw new Error(`Unsafe analytics identifier for ${name}`);
    const pairs = keys.map((key) => `'${key}', json(props -> '$.${key}')`).join(', ');
    return `WHEN '${name}' THEN json_object(${pairs})`;
  })
  .join(' ');

export const ANALYTICS_COLUMNS = `eventId, name, sessionId, signedIn, receivedAt, CASE name ${keptProps} ELSE NULL END AS props`;

export type AnalyticsRow = { eventId: string; name: string; sessionId: string; signedIn: number; receivedAt: number; props: string | null };

export const toSummaryEvent = (row: AnalyticsRow): SummaryEvent => {
  const parsed = row.props ? (JSON.parse(row.props) as Record<string, unknown>) : {};
  const props: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed)) if (value !== null) props[key] = value;
  return { name: row.name, sessionId: row.sessionId, signedIn: row.signedIn === 1, receivedAt: row.receivedAt, props };
};
