import { useCallback, useEffect, useState } from 'react';
import useDB, { type Event, type Task } from '../../../core/hooks/useDB';
import { useOnDataChanged } from '../../../core/hooks/useOnDataChanged';
import type { EventPayload } from '../utils/eventFields';
import { planLinkRepairs } from '../utils/linkRepairs';
import { toDateKey } from '../utils/calendarDates';
import { useReminderPermission } from '../../reminders/useReminderPermission';

type ScheduleInput = { title: string; startDate: string; endDate: string; taskId: number };

const logFailure = (action: string) => (error: unknown) => {
  console.error(`Failed to ${action}`, error);
  return false;
};

/**
 * Events and tasks for the Calendar screen. An event's task link is mirrored on
 * the task (`calendarEventId`); deleting an event only clears that link and never
 * deletes the task.
 */
export const useCalendarData = () => {
  const askForReminder = useReminderPermission();
  const { ready, getEvents, insertEvent, updateEvent, deleteEvent, getTasks, updateTask } = useDB();
  const [events, setEvents] = useState<Event[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);

  /** Mends a link the second write of a pair lost (see linkRepairs.ts), once when the screen opens. */
  const repairLinks = useCallback(async (loadedEvents: Event[], loadedTasks: Task[]) => {
    const repairs = planLinkRepairs(loadedEvents, loadedTasks);
    if (!repairs.length) return;
    await Promise.all(repairs.map((repair) => updateTask(repair.taskId, { calendarEventId: repair.calendarEventId })));
    const fixed = new Map(repairs.map((repair) => [repair.taskId, repair.calendarEventId]));
    setTasks((prev) => prev.map((task) => (fixed.has(task.id) ? { ...task, calendarEventId: fixed.get(task.id) ?? null } : task)));
  }, [updateTask]);

  useEffect(() => {
    if (!ready) return;
    setLoading(true);
    Promise.all([getEvents(), getTasks()])
      .then(([loadedEvents, loadedTasks]) => {
        setEvents(loadedEvents);
        setTasks(loadedTasks);
        return repairLinks(loadedEvents, loadedTasks);
      })
      .catch(logFailure('load calendar data'))
      .finally(() => setLoading(false));
  }, [getEvents, getTasks, ready, repairLinks]);

  // Changes that arrive from the account or another tab: reload without the loading state.
  useOnDataChanged(() => {
    if (!ready) return;
    Promise.all([getEvents(), getTasks()])
      .then(([loadedEvents, loadedTasks]) => {
        setEvents(loadedEvents);
        setTasks(loadedTasks);
      })
      .catch(logFailure('refresh calendar data'));
  });

  /**
   * Mirrors an event link on its task. Linking also moves the task's planned date to the event's day, so a task put
   * on Friday's calendar shows under Friday in Tasks too; unlinking leaves the planned date as it is.
   */
  const setTaskLink = async (taskId: number | null, eventId: number | null, startDate?: string) => {
    if (!taskId) return;
    const day = eventId != null && startDate ? new Date(startDate) : null;
    const changes = day && !Number.isNaN(day.getTime()) ? { calendarEventId: eventId, plannedDate: toDateKey(day) } : { calendarEventId: eventId };
    const updated = await updateTask(taskId, changes);
    if (!updated) return;
    setTasks((prev) => prev.map((task) => (task.id === taskId ? { ...task, ...changes } : task)));
  };

  const insert = async (payload: EventPayload) => {
    const created = await insertEvent(
      payload.title,
      payload.description,
      payload.startDate,
      payload.endDate,
      payload.location,
      payload.taskId,
      payload.reminderMinutesBefore
    );
    setEvents((prev) => [created, ...prev]);
    await setTaskLink(payload.taskId, created.id, created.startDate);
    return true;
  };

  /** Resolves true once saved, so the form can reset. */
  const createEvent = (payload: EventPayload) => {
    askForReminder(payload.reminderMinutesBefore);
    return insert(payload).catch(logFailure('add event'));
  };

  /** Quick-schedules a task (from "convert" or a suggestion) as an event linked to it. */
  const scheduleTask = (input: ScheduleInput, action: string) =>
    insert({ ...input, description: null, location: null, reminderMinutesBefore: null }).catch(logFailure(action));

  const saveEvent = async (id: number, payload: EventPayload) => {
    askForReminder(payload.reminderMinutesBefore);
    const previousTaskId = events.find((entry) => entry.id === id)?.taskId ?? null;
    try {
      const updated = await updateEvent(id, payload);
      if (!updated) return false;
      setEvents((prev) => prev.map((entry) => (entry.id === id ? updated : entry)));
      if (previousTaskId !== payload.taskId) await setTaskLink(previousTaskId, null);
      await setTaskLink(payload.taskId, updated.id, updated.startDate);
      return true;
    } catch (error) {
      return logFailure('update event')(error);
    }
  };

  const removeEvent = async (event: Event) => {
    try {
      const deleted = await deleteEvent(event.id);
      if (!deleted) return false;
      setEvents((prev) => prev.filter((entry) => entry.id !== event.id));
      await setTaskLink(event.taskId, null);
      return true;
    } catch (error) {
      return logFailure('delete event')(error);
    }
  };

  return { events, tasks, loading, createEvent, scheduleTask, saveEvent, removeEvent };
};

export type CalendarData = ReturnType<typeof useCalendarData>;
