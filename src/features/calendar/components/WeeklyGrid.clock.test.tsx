import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WeeklyGrid from './WeeklyGrid';
import { themes } from '../../../core/themes';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_key: string, fallback?: string) => fallback ?? _key, i18n: { language: 'en' } }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const show = () =>
  render(<WeeklyGrid events={[]} weekStartDate={new Date(2026, 11, 28)} theme={themes.light} onEventClick={() => undefined} />);
const minutes = (n: number) => act(() => vi.advanceTimersByTime(n * 60_000));
const bold = (label: RegExp) => screen.getByText(label).style.fontWeight === '700';

describe('a week grid left open', () => {
  it('moves the now line as time passes', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 30, 10, 0));
    show();
    const before = parseFloat(screen.getByTestId('now-line').style.top);
    minutes(60);
    expect(parseFloat(screen.getByTestId('now-line').style.top)).toBeGreaterThan(before);
  });

  it('moves "today" to the next day after midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59));
    show();
    expect(bold(/31/)).toBe(true);
    minutes(2);
    expect(bold(/31/)).toBe(false);
    expect(bold(/Fri/)).toBe(true);
  });
});
