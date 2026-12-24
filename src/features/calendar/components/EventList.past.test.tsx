import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event } from '../../../core/hooks/useDB';
import EventList from './EventList';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, values?: { count?: number }) => (values?.count === undefined ? key : `${key} ${values.count}`) }),
}));
vi.mock('../../../core/hooks/useAccessibility', () => ({ default: () => ({ speak: vi.fn() }) }));
vi.mock('../../../core/context/ThemeContext', async () => {
  const { themes } = await import('../../../core/themes');
  return { useTheme: () => ({ theme: themes.light }) };
});
vi.mock('./CalendarHelp', () => ({ HelpHeading: ({ children }: { children: React.ReactNode }) => <h3>{children}</h3> }));

const event = (id: number, title: string, startDate: string, endDate: string | null = null) => ({ id, title, startDate, endDate }) as Event;
const format = { day: () => '', weekday: () => '', timeRange: () => '' };
const actions = { startEdit: vi.fn(), cancelEdit: vi.fn(), save: vi.fn(async () => true), remove: vi.fn(async () => true) };

const show = (events: Event[]) => render(<EventList events={events} tasks={[]} palette={['red']} editingId={null} format={format} actions={actions} />);
const titles = () => screen.queryAllByRole('listitem').map((item) => item.firstElementChild?.firstElementChild?.textContent);

describe('the event list and what is over', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 5, 15, 0));
  });
  afterEach(() => vi.useRealTimers());

  const events = [
    event(1, 'Last spring', '2026-04-02T09:00'),
    event(2, 'Yesterday', '2026-10-04T09:00'),
    event(3, 'This morning', '2026-10-05T09:00'),
    event(4, 'Trip', '2026-10-03T09:00', '2026-10-07T09:00'),
    event(5, 'Next week', '2026-10-12T09:00'),
  ];

  it('lists today and what is still going or coming, and keeps earlier days behind a button, latest first', () => {
    show(events);
    expect(titles()).toEqual(['This morning', 'Trip', 'Next week']);
    fireEvent.click(screen.getByRole('button', { name: 'calendarShowPast 2' }));
    expect(titles()).toEqual(['This morning', 'Trip', 'Next week', 'Yesterday', 'Last spring']);
  });

  it('shows no button when nothing is over', () => {
    show([events[4]]);
    expect(screen.queryByRole('button', { name: /calendarShowPast/ })).toBeNull();
  });
});
