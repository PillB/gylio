/** The routine limit test's results in the admin analytics tab, with the real English catalogue. */
import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ready as languageReady } from '../../i18n/i18n.js';

// The language file arrives after the module loads; render only once it has.
beforeAll(() => languageReady);

vi.mock('../../core/context/ThemeContext', async () => {
  const { themes } = await import('../../core/themes');
  return { useTheme: () => ({ theme: themes.light }) };
});
const analytics = vi.hoisted(() => vi.fn());
const health = vi.hoisted(() => vi.fn());
vi.mock('../billing/billingApi', () => ({ adminApi: { analytics, health } }));

import { AnalyticsTab } from './AnalyticsTab';

const summary = {
  days: 7, truncated: false, events: 10, sessions: 4, signedInSessions: 1,
  totals: [], funnel: [], experiments: [], ads: [], daily: [],
};

const emptyHealth = { days: 7, truncated: false, sessions: 0, vitals: [], errors: { total: 0, sessions: 0, kinds: [] }, crashFreeSessions: null };
beforeEach(() => health.mockResolvedValue(emptyHealth));
afterEach(() => { cleanup(); analytics.mockReset(); health.mockReset(); });

describe('the routine limit test in the admin analytics', () => {
  it('shows each group with its 7 to 28 day funnel and its guardrails', async () => {
    analytics.mockResolvedValue({
      ...summary,
      routineLimit: [{ variant: 'three_plus_surprise', exposed: 120, reached1Day: 80, reached7Days: 40, reached28Days: 18, from7To28: 0.45, limitReachedSessions: 30, extraGiven: 38, seePro: 2, created: 150, deleted: 9 }],
    });
    render(<AnalyticsTab />);
    const table = await screen.findByRole('table', { name: 'Routine limit test' });
    const cells = within(table).getAllByRole('cell').map((cell) => cell.textContent);
    expect(cells).toEqual(['three_plus_surprise', '120', '80', '40', '18', '45%', '30', '38', '2', '150', '9']);
    expect(within(table).getByRole('columnheader', { name: '7 → 28 days' })).toBeTruthy();
    expect(screen.getByText(/about 470 devices per group that reached 7 days/)).toBeTruthy();
  });

  it('shows an empty table, not an error, from a server that does not report the test yet', async () => {
    analytics.mockResolvedValue(summary);
    render(<AnalyticsTab />);
    const table = await screen.findByRole('table', { name: 'Routine limit test' });
    expect(within(table).queryAllByRole('cell')).toEqual([]);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('speed and errors from real devices in the admin analytics', () => {
  it('shows each measured vital at its 75th percentile and the sessions without an error', async () => {
    analytics.mockResolvedValue({ ...summary, routineLimit: [] });
    health.mockResolvedValue({
      ...emptyHealth, sessions: 10, crashFreeSessions: 0.9,
      vitals: [
        { metric: 'LCP', samples: 40, p75: 2300, good: 0.8, poor: 0.05 },
        { metric: 'INP', samples: 0, p75: null, good: 0, poor: 0 },
      ],
      errors: { total: 3, sessions: 1, kinds: [{ kind: 'TypeError', count: 3 }] },
    });
    render(<AnalyticsTab />);
    const section = await screen.findByRole('region', { name: 'Speed and errors on real devices' });
    expect(await within(section).findByRole('rowheader', { name: 'LCP' })).toBeTruthy();
    expect(within(section).queryByRole('rowheader', { name: 'INP' }), 'a vital with no samples stays out of the table').toBeNull();
    expect(within(section).getByText('2,300')).toBeTruthy();
    expect(within(section).getByText('Sessions without an error: 90%')).toBeTruthy();
    expect(within(section).getByText('TypeError: 3')).toBeTruthy();
  });

  it('says so, instead of showing an empty table, before any measurement arrives', async () => {
    analytics.mockResolvedValue({ ...summary, routineLimit: [] });
    render(<AnalyticsTab />);
    expect(await screen.findByText('No measurements yet in this period.')).toBeTruthy();
    expect(screen.getByText('No errors reported in this period.')).toBeTruthy();
  });
});

describe('the A/B readout and activation in the admin analytics', () => {
  it('says how far each test is from its planned size and hides the comparison until then', async () => {
    analytics.mockResolvedValue({
      ...summary, routineLimit: [],
      experiments: [
        { experiment: 'trial_cta_copy', variant: 'start_trial', exposed: 1200, trials: 90, checkouts: 10, trialRate: 0.075 },
        { experiment: 'trial_cta_copy', variant: 'try_free_no_card', exposed: 1180, trials: 140, checkouts: 12, trialRate: 0.119 },
      ],
    });
    render(<AnalyticsTab />);
    const table = await screen.findByRole('table', { name: 'What each test shows so far' });
    const cells = within(table).getAllByRole('cell').map((cell) => cell.textContent);
    expect(cells).toEqual(['trial_cta_copy', 'Still collecting: the smallest group has 1,180 of the 7,600 sessions planned.']);
    expect(screen.getByText(/\(7,600 sessions per variant\)/)).toBeTruthy();
  });

  it('shows the share of sessions that completed a task or made a routine', async () => {
    analytics.mockResolvedValue({
      ...summary, sessions: 40, routineLimit: [],
      totals: [{ name: 'task_completed', events: 30, sessions: 10 }, { name: 'routine_created', events: 3, sessions: 2 }],
    });
    render(<AnalyticsTab />);
    const table = await screen.findByRole('table', { name: 'Activation (sessions that did the first useful thing)' });
    const cells = within(table).getAllByRole('cell').map((cell) => cell.textContent);
    expect(cells).toEqual(['Completed a task', '10', '25%', 'Made a routine', '2', '5%']);
  });
});
