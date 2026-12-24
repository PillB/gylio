import { describe, expect, it } from 'vitest';
import { dueReminders, LATE_GRACE_MS, type ReminderSource } from './dueReminders';

const event = (over: Partial<ReminderSource> = {}): ReminderSource => ({
  kind: 'event', id: 7, title: 'Dentist', start: '2026-10-05T15:00', minutesBefore: 30, ...over,
});
const at = (local: string) => new Date(local).getTime();
const due = (source: ReminderSource, now: string, shown: string[] = []) => dueReminders([source], at(now), new Set(shown));

describe('dueReminders', () => {
  it('is due from the chosen number of minutes before the start until a little after it', () => {
    expect(due(event(), '2026-10-05T14:29:59')).toEqual([]);
    expect(due(event(), '2026-10-05T14:30')).toHaveLength(1);
    expect(dueReminders([event()], at('2026-10-05T15:00') + LATE_GRACE_MS, new Set())).toHaveLength(1);
    expect(dueReminders([event()], at('2026-10-05T15:00') + LATE_GRACE_MS + 1, new Set())).toEqual([]);
  });

  it('is not due for an event weeks away (a long browser timer used to fire at once)', () => {
    expect(due(event({ start: '2026-12-05T15:00' }), '2026-10-05T14:30')).toEqual([]);
  });

  it('is shown once, and again after the event is moved or the reminder changed', () => {
    const [first] = due(event(), '2026-10-05T14:40');
    expect(due(event(), '2026-10-05T14:45', [first.key])).toEqual([]);
    expect(due(event({ start: '2026-10-05T15:10' }), '2026-10-05T14:45', [first.key])).toHaveLength(1);
    expect(due(event({ minutesBefore: 20 }), '2026-10-05T14:45', [first.key])).toHaveLength(1);
  });

  it('keeps an event and a social plan with the same number apart', () => {
    const [first] = due(event(), '2026-10-05T14:40');
    expect(due(event({ kind: 'social' }), '2026-10-05T14:40', [first.key])).toHaveLength(1);
  });

  it('says nothing without a reminder, without a time, or with a date only', () => {
    for (const over of [{ minutesBefore: null }, { minutesBefore: -5 }, { start: null }, { start: '2026-10-05' }, { start: 'soon' }]) {
      expect(due(event(over as Partial<ReminderSource>), '2026-10-05T14:40'), JSON.stringify(over)).toEqual([]);
    }
  });

  it('includes a reminder of zero minutes at the start itself', () => {
    expect(due(event({ minutesBefore: 0 }), '2026-10-05T15:00')).toHaveLength(1);
  });
});
