import { describe, expect, it } from 'vitest';
import { useZoneAndClock } from '../../../test/timeZone';
import { buildConvertedEventInput } from './convertSlot';
import type { SchedulableTask } from './scheduleSuggestions';

const task = (overrides: Partial<SchedulableTask> = {}): SchedulableTask => ({
  id: 8,
  title: 'Call mom',
  plannedDate: null,
  focusPresetMinutes: null,
  estimateMin: null,
  calendarEventId: null,
  ...overrides,
});
const event = (id: number, startDate: string, endDate: string) => ({ id, startDate, endDate });
const at = (hour: number, minute = 0) => new Date(2026, 2, 9, hour, minute);
const slot = (input: Partial<Parameters<typeof buildConvertedEventInput>[0]>) => {
  const { startDate, endDate } = buildConvertedEventInput({ task: task(), events: [], selectedDate: '2026-03-09', now: at(9), ...input });
  return [startDate, endDate];
};

describe('buildConvertedEventInput', () => {
  it('starts at the next five minutes when the day is free, for 30 minutes unless the task says otherwise', () => {
    expect(slot({ now: at(9, 2) })).toEqual(['2026-03-09T09:05', '2026-03-09T09:35']);
    expect(slot({ now: at(9), task: task({ estimateMin: 60 }) })).toEqual(['2026-03-09T09:00', '2026-03-09T10:00']);
  });

  it('goes after what is already on the calendar, not on top of it', () => {
    const events = [event(1, '2026-03-09T08:30', '2026-03-09T10:00'), event(2, '2026-03-09T10:15', '2026-03-09T11:00')];
    expect(slot({ events })).toEqual(['2026-03-09T11:00', '2026-03-09T11:30']);
  });

  it('waits for the morning when it is early, and for the next day when the day is over or full', () => {
    expect(slot({ now: at(5, 40) })).toEqual(['2026-03-09T08:00', '2026-03-09T08:30']);
    expect(slot({ now: at(19, 45) })).toEqual(['2026-03-10T08:00', '2026-03-10T08:30']);
    expect(slot({ now: at(22) })).toEqual(['2026-03-10T08:00', '2026-03-10T08:30']);
    expect(slot({ events: [event(1, '2026-03-09T07:00', '2026-03-09T21:00')] })).toEqual(['2026-03-10T08:00', '2026-03-10T08:30']);
  });

  it('uses the day that is open in the calendar, unless it is past', () => {
    expect(slot({ selectedDate: '2026-03-12' })).toEqual(['2026-03-12T08:00', '2026-03-12T08:30']);
    expect(slot({ selectedDate: '2026-03-02' })).toEqual(['2026-03-09T09:00', '2026-03-09T09:30']);
  });

  it('still books a task longer than any day has room for, at the current time', () => {
    expect(slot({ task: task({ estimateMin: 13 * 60 }) })).toEqual(['2026-03-09T09:00', '2026-03-09T22:00']);
  });

  describe('where the clocks change', () => {
    useZoneAndClock('America/New_York', '2026-03-08T02:00:00Z');

    // On 8 March 2026 New York moves from UTC-5 to UTC-4: today's offset applied to tomorrow would book 09:00.
    it('books 08:00 on the first day of daylight saving time, seen from the evening before', () => {
      expect(slot({ selectedDate: '2026-03-07', now: new Date() })).toEqual(['2026-03-08T08:00', '2026-03-08T08:30']);
    });
  });
});
