/**
 * A task and its calendar event point at each other: the event holds `taskId`, the task holds `calendarEventId`.
 * They are written one after the other, and the second write can be lost (tab closed between them, an older build
 * that could not clear the task's link, an event that arrived from another device before its task). The screen then
 * treats a task as scheduled when its event is gone, so it never offers the task again.
 *
 * `planLinkRepairs` names only the two repairs that cannot be wrong:
 *   - a task points at an event that does not exist: clear the link;
 *   - an event names a task that exists and the task points nowhere: point it back at the event.
 * It leaves every other disagreement alone (a task pointing at an event that names a different task, say), because
 * there is no way to know which side the person meant.
 */
export interface LinkedEvent { id: number; taskId: number | null }
export interface LinkedTask { id: number; calendarEventId: number | null }
export interface LinkRepair { taskId: number; calendarEventId: number | null }

export function planLinkRepairs(events: readonly LinkedEvent[], tasks: readonly LinkedTask[]): LinkRepair[] {
  const eventIds = new Set(events.map((event) => event.id));
  const repairs: LinkRepair[] = [];
  const claimed = new Set<number>();
  for (const task of tasks) {
    if (task.calendarEventId != null && !eventIds.has(task.calendarEventId)) {
      repairs.push({ taskId: task.id, calendarEventId: null });
    }
  }
  const unlinked = new Map(tasks.filter((task) => task.calendarEventId == null).map((task) => [task.id, task]));
  // Newest event first, so when two events name one task the later one is the one the task points back at.
  for (const event of [...events].sort((a, b) => b.id - a.id)) {
    if (event.taskId == null || !unlinked.has(event.taskId) || claimed.has(event.taskId)) continue;
    claimed.add(event.taskId);
    repairs.push({ taskId: event.taskId, calendarEventId: event.id });
  }
  return repairs;
}
