import { describe, expect, it } from 'vitest';
import { daysCovered } from './eventSpan';
import { layoutWeek } from './weekLayout';

// Monday 5 to Sunday 11 October 2026.
const week = Array.from({ length: 7 }, (_, i) => new Date(2026, 9, 5 + i));
const event = (id: string, startDate: string, endDate: string | null = null) => ({ id, startDate, endDate });
const blocks = (events: ReturnType<typeof event>[]) =>
  layoutWeek(events, week).days.flatMap((day, i) => day.map((b) => [i, b.event.id, b.start, b.end, b.column, b.columns]));

describe('layoutWeek', () => {
  it('cuts an overnight event at midnight into one block on each day', () => {
    expect(blocks([event('shift', '2026-10-05T22:00', '2026-10-06T02:00')])).toEqual([
      [0, 'shift', 22, 24, 0, 1],
      [1, 'shift', 0, 2, 0, 1],
    ]);
  });

  it('stretches the hours shown to fit early and late events, and keeps 6 to 22 otherwise', () => {
    expect(layoutWeek([], week)).toMatchObject({ hourStart: 6, hourEnd: 22 });
    expect(layoutWeek([event('flight', '2026-10-07T04:30', '2026-10-07T05:30')], week)).toMatchObject({ hourStart: 4, hourEnd: 22 });
    expect(layoutWeek([event('late', '2026-10-07T23:00', '2026-10-07T23:30')], week)).toMatchObject({ hourStart: 6, hourEnd: 24 });
  });

  it('puts events at the same time side by side, and reuses a column that is free again', () => {
    const result = blocks([
      event('a', '2026-10-05T09:00', '2026-10-05T11:00'),
      event('b', '2026-10-05T09:30', '2026-10-05T10:00'),
      event('c', '2026-10-05T10:00', '2026-10-05T12:00'),
      event('d', '2026-10-05T14:00', '2026-10-05T15:00'),
    ]);
    expect(result).toEqual([
      [0, 'a', 9, 11, 0, 2],
      [0, 'b', 9.5, 10, 1, 2],
      [0, 'c', 10, 12, 1, 2],
      [0, 'd', 14, 15, 0, 1],
    ]);
  });

  it('counts two events without an end time, at the same minute, as overlapping', () => {
    expect(blocks([event('a', '2026-10-05T09:00'), event('b', '2026-10-05T09:00')]).map((b) => b.slice(4))).toEqual([[0, 2], [1, 2]]);
  });

  it('leaves out events of other weeks and events with no start', () => {
    expect(blocks([event('next', '2026-10-12T09:00'), event('bad', '')])).toEqual([]);
  });
});

describe('daysCovered', () => {
  const days = (start: string, end: string | null) => daysCovered(event('e', start, end)).map((d) => d.getDate());

  it('is every day an event touches, but not the day after one that ends at midnight', () => {
    expect(days('2026-10-05T10:00', '2026-10-07T12:00')).toEqual([5, 6, 7]);
    expect(days('2026-10-05T23:00', '2026-10-06T00:00')).toEqual([5]);
    expect(days('2026-10-05T23:00', null)).toEqual([5]);
  });

  it('stops after two months, whatever the end date says', () => {
    expect(days('2026-10-05T10:00', '2036-10-05T10:00')).toHaveLength(62);
  });
});
