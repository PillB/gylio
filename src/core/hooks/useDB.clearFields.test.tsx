/**
 * A field the person clears must stay cleared. `updateTask` and `updateEvent` merged with `updates.x ?? current.x`,
 * and `null` is exactly the value that means "nothing": unlinking a task from its event, removing a reminder or a
 * location all kept the old value in the saved copy while the screen (which updates its own state) showed it gone,
 * until the next reload. These tests use the real on-device database, not a mock, and read the row back.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import useDB from './useDB';

async function openDb() {
  const hook = renderHook(() => useDB());
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  return hook.result.current;
}

describe('clearing a field on an existing record', () => {
  beforeEach(() => localStorage.clear());

  it('saves an event without a reminder, location, end time or task link when the person removes them', async () => {
    const db = await openDb();
    const task = await db.insertTask('Pay rent', 'pending');
    const event = await db.insertEvent('Rent', 'note', '2026-11-16T09:00:00.000Z', '2026-11-16T10:00:00.000Z', 'Bank', task.id, 15);
    expect(event.reminderMinutesBefore, 'precondition: the event starts with a reminder').toBe(15);

    await db.updateEvent(event.id, { description: null, endDate: null, location: null, taskId: null, reminderMinutesBefore: null });

    const saved = await db.getEventById(event.id);
    expect(saved).toMatchObject({ description: null, endDate: null, location: null, taskId: null, reminderMinutesBefore: null });
  });

  it('saves a task without its calendar link or planned date when the person clears them', async () => {
    const db = await openDb();
    const task = await db.insertTask('Pay rent', 'pending', [], '2026-11-16', 7, 25, 'medium', 'after coffee', 30);

    await db.updateTask(task.id, { calendarEventId: null, plannedDate: null, focusPresetMinutes: null, implementationIntention: null, estimateMin: null });

    const saved = await db.getTaskById(task.id);
    expect(saved).toMatchObject({ calendarEventId: null, plannedDate: null, focusPresetMinutes: null, implementationIntention: null, estimateMin: null });
  });

  it('leaves a field alone when the update does not mention it', async () => {
    const db = await openDb();
    const task = await db.insertTask('Pay rent', 'pending', [], '2026-11-16', 7);
    await db.updateTask(task.id, { title: 'Pay the rent' });
    expect(await db.getTaskById(task.id)).toMatchObject({ title: 'Pay the rent', plannedDate: '2026-11-16', calendarEventId: 7 });
  });
});
