import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Event } from '../../../core/hooks/useDB';
import WeeklyGrid from './WeeklyGrid';
import { themes } from '../../../core/themes';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_key: string, fallback?: string) => fallback ?? _key, i18n: { language: 'en' } }),
}));

const event = (id: number, title: string, startDate: string, endDate: string) => ({ id, title, startDate, endDate }) as Event;

const show = (events: Event[]) =>
  render(<WeeklyGrid events={events} weekStartDate={new Date(2026, 9, 5)} theme={themes.light} onEventClick={() => undefined} />);

describe('WeeklyGrid event placement', () => {
  it('shows an overnight event on both days and names both', () => {
    show([event(1, 'Night shift', '2026-10-05T22:00', '2026-10-06T06:00')]);
    const blocks = screen.getAllByRole('button', { name: /Night shift/ });
    expect(blocks).toHaveLength(2);
    expect(blocks[0].getAttribute('aria-label')).toMatch(/Mon.*10:00 PM.*Tue.*6:00 AM/);
  });

  it('does not stack two events of the same time on top of each other', () => {
    show([
      event(1, 'Dentist', '2026-10-05T09:00', '2026-10-05T10:00'),
      event(2, 'Call', '2026-10-05T09:00', '2026-10-05T10:00'),
    ]);
    const [a, b] = [screen.getByRole('button', { name: /Dentist/ }), screen.getByRole('button', { name: /Call/ })];
    expect(a.style.left).not.toBe(b.style.left);
  });

  it('keeps the same time in view when an early event arrives after the first paint', () => {
    const grid = (events: Event[]) => (
      <WeeklyGrid events={events} weekStartDate={new Date(2026, 9, 5)} theme={themes.light} onEventClick={() => undefined} />
    );
    const view = render(grid([]));
    const region = screen.getByRole('region', { name: 'Weekly calendar' });
    region.scrollTop = 200;
    view.rerender(grid([event(1, 'Flight', '2026-10-07T04:00', '2026-10-07T05:00')]));
    // Two hours of 56px were added above.
    expect(region.scrollTop).toBe(312);
  });
});
