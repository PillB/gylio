/** Real on-device database: the task/event link survives deleting, reloading and a lost second write. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import useDB from '../../../core/hooks/useDB';
import { useCalendarData } from './useCalendarData';

const both = () => renderHook(() => ({ cal: useCalendarData(), db: useDB() }));

describe('task and event links, on the real database', () => {
  beforeEach(() => localStorage.clear());

  it('after an event is deleted its task is free to schedule again, also after a reload', async () => {
    const first = both();
    await waitFor(() => expect(first.result.current.db.ready).toBe(true));
    const task = await first.result.current.db.insertTask('Pay rent', 'pending');
    await act(async () => { await first.result.current.cal.scheduleTask({ title: 'Pay rent', startDate: '2026-11-16T09:00:00.000Z', endDate: '2026-11-16T09:30:00.000Z', taskId: task.id }, 'schedule'); });
    await waitFor(() => expect(first.result.current.cal.events).toHaveLength(1));
    expect((await first.result.current.db.getTaskById(task.id))?.calendarEventId).toBe(first.result.current.cal.events[0].id);

    await act(async () => { await first.result.current.cal.removeEvent(first.result.current.cal.events[0]); });
    first.unmount();

    const reopened = both();
    await waitFor(() => expect(reopened.result.current.cal.loading).toBe(false));
    expect(reopened.result.current.cal.tasks.find((t) => t.id === task.id)?.calendarEventId).toBeNull();
    expect((await reopened.result.current.db.getTaskById(task.id))?.calendarEventId).toBeNull();
  });

  it('mends a link that older data already lost: a task pointing at an event that is gone, an event whose task forgot it', async () => {
    const seed = renderHook(() => useDB());
    await waitFor(() => expect(seed.result.current.ready).toBe(true));
    const db = seed.result.current;
    const dangling = await db.insertTask('Dangling', 'pending', [], null, 99);
    const forgetful = await db.insertTask('Forgetful', 'pending');
    const event = await db.insertEvent('Forgetful', null, '2026-11-16T09:00:00.000Z', '2026-11-16T09:30:00.000Z', null, forgetful.id);
    seed.unmount();

    const screen = both();
    await waitFor(() => expect(screen.result.current.cal.loading).toBe(false));
    await waitFor(async () => {
      expect((await screen.result.current.db.getTaskById(dangling.id))?.calendarEventId).toBeNull();
      expect((await screen.result.current.db.getTaskById(forgetful.id))?.calendarEventId).toBe(event.id);
    });
  });
});
