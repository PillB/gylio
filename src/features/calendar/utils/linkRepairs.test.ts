import { describe, expect, it } from 'vitest';
import { planLinkRepairs } from './linkRepairs';

describe('planLinkRepairs', () => {
  it('clears a task link whose event no longer exists, so the task can be scheduled again', () => {
    expect(planLinkRepairs([], [{ id: 1, calendarEventId: 9 }])).toEqual([{ taskId: 1, calendarEventId: null }]);
  });

  it('points a task back at the event that names it when the second write was lost', () => {
    expect(planLinkRepairs([{ id: 4, taskId: 1 }], [{ id: 1, calendarEventId: null }])).toEqual([{ taskId: 1, calendarEventId: 4 }]);
  });

  it('chooses the newest event when two name the same task', () => {
    const events = [{ id: 4, taskId: 1 }, { id: 6, taskId: 1 }];
    expect(planLinkRepairs(events, [{ id: 1, calendarEventId: null }])).toEqual([{ taskId: 1, calendarEventId: 6 }]);
  });

  it('leaves a consistent pair, an event with no task, and a task that names another task\'s event alone', () => {
    const events = [{ id: 4, taskId: 1 }, { id: 5, taskId: null }, { id: 7, taskId: 3 }];
    const tasks = [{ id: 1, calendarEventId: 4 }, { id: 2, calendarEventId: 7 }, { id: 3, calendarEventId: 7 }];
    expect(planLinkRepairs(events, tasks)).toEqual([]);
  });

  it('ignores an event that names a task that does not exist', () => {
    expect(planLinkRepairs([{ id: 4, taskId: 99 }], [{ id: 1, calendarEventId: null }])).toEqual([]);
  });
});
