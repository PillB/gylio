import { describe, expect, it } from 'vitest';
import { nextEventToday } from './nextEvent';

const now = new Date(2026, 8, 15, 12, 0);
const event = (title: string, startDate: string, endDate: string | null = null) => ({ title, startDate, endDate });
const pick = (...events: ReturnType<typeof event>[]) => nextEventToday(events, now)?.title ?? null;

describe('nextEventToday', () => {
  it('names the next event still to start, ahead of one already going on', () => {
    expect(pick(event('Now', '2026-09-15T11:00', '2026-09-15T13:00'), event('Later', '2026-09-15T16:00'), event('Soon', '2026-09-15T14:00'))).toBe('Soon');
  });

  it('keeps an event that has begun, also one from the night before, when nothing else is left today', () => {
    expect(pick(event('Dentist', '2026-09-15T11:30'))).toBe('Dentist');
    expect(pick(event('Shift', '2026-09-14T22:00', '2026-09-15T14:00'))).toBe('Shift');
  });

  it('leaves out what is over and what starts another day', () => {
    expect(pick(event('Past', '2026-09-15T09:00'), event('Tomorrow', '2026-09-16T09:00'), event('Bad', ''))).toBeNull();
  });
});
