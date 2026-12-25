import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TaskList from './TaskList';
import { UNDO_WINDOW_MS } from '../hooks/useDeferredDelete';
import { getLocalDateKey } from '../../../core/hooks/useClock';
import { addDaysToKey } from '../utils/taskViews';

// Characterization tests for the Tasks screen. They pin user-visible
// behaviour so the view can be split into smaller pieces without regressions.

type TestTask = {
  id: number;
  title: string;
  status: 'pending' | 'completed';
  plannedDate: string | null;
  subtasks: { label: string; done: boolean }[];
  energyRequired: 'tiny' | 'low' | 'medium' | 'high';
  implementationIntention: string | null;
  timeLog: { type: string; actualSeconds: number; completed: boolean }[];
  completedSteps: number;
  totalSteps: number;
  steps: string[];
  updatedAt?: string;
};

const state = { tasks: [] as TestTask[], loading: false };

const addTask = vi.fn(async (input: Record<string, unknown>) => ({ id: 99, ...input }));
const updateTaskDetails = vi.fn(async (id: number, updates: Record<string, unknown>) => ({ id, ...updates }));
const removeTask = vi.fn(async () => true);
const toggleTaskStatus = vi.fn(async () => undefined);
const toggleSubtask = vi.fn(async () => undefined);
const refreshTasks = vi.fn(async () => undefined);
const showSuccess = vi.fn();
const startTask = vi.fn();
const track = vi.fn();

vi.mock('../hooks/useTasks', () => ({
  default: () => ({
    tasks: state.tasks,
    loading: state.loading,
    toggleTaskStatus,
    toggleSubtask,
    addTask,
    updateTaskDetails,
    removeTask,
    refreshTasks,
  }),
}));
const timer = vi.hoisted(() => ({ taskId: null as number | null, stopTimer: vi.fn() }));
vi.mock('../../../core/context/TaskTimerContext', () => ({
  useTaskTimer: () => ({
    activeTimer: timer.taskId === null ? null : { taskId: timer.taskId, phase: 'focus', status: 'running', remainingSeconds: 60, totalSeconds: 1500, focusSessionsCompleted: 0, phaseStartedAt: new Date().toISOString(), endsAt: Date.now() + 60_000 },
    stopTimer: timer.stopTimer,
    version: 0,
    startTask,
    settings: { focusMinutes: 25 },
  }),
}));
const dbApi = { appendTaskTimeLog: async () => undefined };
vi.mock('../../../core/hooks/useDB', () => ({ default: () => dbApi }));
vi.mock('../../../core/context/ToastContext', () => ({ useToast: () => ({ success: showSuccess }) }));
vi.mock('../../../core/hooks/useAccessibility', () => ({ default: () => ({ speak: () => undefined }) }));
vi.mock('../../../core/analytics', () => ({
  track: (...args: unknown[]) => track(...args),
  Events: { TASK_CREATED: 'task_created', TASK_COMPLETED: 'task_completed', ALL_TODAY_TASKS_DONE: 'all_done', SCREEN_STATE: 'screen_state' },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallbackOrOptions?: Record<string, unknown> | string, maybeOptions?: Record<string, unknown>) => {
      const options = typeof fallbackOrOptions === 'object' ? fallbackOrOptions : maybeOptions;
      return options && Object.keys(options).length ? `${key} ${JSON.stringify(options)}` : key;
    },
    i18n: { language: 'en' },
  }),
}));

const todayKey = getLocalDateKey();

const makeTask = (id: number, title: string, overrides: Partial<TestTask> = {}): TestTask => ({
  id,
  title,
  status: 'pending',
  plannedDate: todayKey,
  subtasks: [],
  energyRequired: 'medium',
  implementationIntention: null,
  timeLog: [],
  completedSteps: 0,
  totalSteps: 0,
  steps: [],
  ...overrides,
});

const titleInput = () => screen.getByPlaceholderText('taskPlaceholder') as HTMLInputElement;
const openTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));

beforeEach(() => {
  state.tasks = [];
  state.loading = false;
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('TaskList', () => {
  it('keeps a task card compact: start, edit and delete share one row, and the energy badge shares a row with the date', () => {
    state.tasks = [makeTask(1, 'Write report')];
    render(<TaskList />);
    const start = screen.getByRole('button', { name: /tasks\.startTwoAria/ });
    expect(screen.getByRole('button', { name: /^tasks\.editNamed / }).parentElement).toBe(start.parentElement);
    expect(screen.getByRole('button', { name: /^tasks\.deleteNamed / }).parentElement).toBe(start.parentElement);
    const date = screen.getByText(/tasks\.plannedDateLabel/);
    expect(date.parentElement?.textContent).toMatch(/medium|energy/i);
  });

  it('explains focus blocks only when a task is listed to start one on', () => {
    const { unmount } = render(<TaskList />);
    expect(screen.queryByRole('region', { name: 'tasks.focusAreaAria' })).toBeNull();
    expect(screen.queryByText(/tasks\.timerStartHint/)).toBeNull();
    unmount();

    state.tasks = [makeTask(1, 'Write report')];
    render(<TaskList />);
    expect(within(screen.getByRole('region', { name: 'tasks.focusAreaAria' })).getByText(/tasks\.timerStartHint/)).toBeTruthy();
    // A view with nothing in it has no task to point at either.
    openTab('tasks.viewBacklog');
    expect(screen.queryByText('Write report')).toBeNull();
    expect(screen.queryByRole('region', { name: 'tasks.focusAreaAria' })).toBeNull();
  });

  it('counts whether the list was empty or not, once for each state it shows', () => {
    state.tasks = [makeTask(1, 'Write report')];
    render(<TaskList />);
    const sent = () => track.mock.calls.filter(([name]) => name === 'screen_state').map(([, props]) => props);
    expect(sent()).toEqual([{ screen: 'tasks', state: 'has_items' }]);
    openTab('tasks.viewBacklog');
    expect(sent()).toEqual([{ screen: 'tasks', state: 'has_items' }, { screen: 'tasks', state: 'empty' }]);
  });

  it('keeps list semantics valid: every list item sits directly in a list, and lists hold only items', () => {
    state.tasks = [makeTask(1, 'Today task'), makeTask(2, 'Second task')];
    const { container } = render(<TaskList />);
    const items = container.querySelectorAll('[role="listitem"]');
    expect(items.length).toBe(2);
    items.forEach((item) => expect(item.parentElement?.getAttribute('role')).toBe('list'));
    container.querySelectorAll('[role="list"]').forEach((list) => {
      Array.from(list.children).forEach((child) => expect(child.getAttribute('role')).toBe('listitem'));
    });
  });

  it('offers a 2-minute start next to the full focus block, and each starts the timer with its own length', () => {
    state.tasks = [makeTask(1, 'Write report')];
    render(<TaskList />);
    fireEvent.click(screen.getByRole('button', { name: /tasks\.startTwoAria/ }));
    expect(startTask).toHaveBeenLastCalledWith(1, 2);
    fireEvent.click(screen.getByRole('button', { name: /tasks\.startTimerAria/ }));
    expect(startTask).toHaveBeenLastCalledWith(1);
  });

  it('gives every button on a task card a 44px touch target, the focus starts included', () => {
    state.tasks = [makeTask(1, 'Write report')];
    render(<TaskList />);
    const card = screen.getByRole('listitem');
    const buttons = within(card).getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(
      expect.arrayContaining([expect.stringMatching(/tasks\.startTwoAria/), expect.stringMatching(/tasks\.startTimerAria/)]),
    );
    const short = buttons
      .filter((b) => !(parseInt(b.style.minHeight, 10) >= 44))
      .map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(short).toEqual([]);
  });

  it('filters tasks by the selected view', () => {
    state.tasks = [
      makeTask(1, 'Today task'),
      makeTask(2, 'In three days', { plannedDate: addDaysToKey(todayKey, 3) }),
      makeTask(3, 'Someday task', { plannedDate: null }),
    ];
    render(<TaskList />);
    expect(screen.getByText('Today task')).toBeTruthy();
    expect(screen.queryByText('In three days')).toBeNull();

    openTab('tasks.viewWeek');
    expect(screen.getByText('In three days')).toBeTruthy();
    expect(screen.queryByText('Someday task')).toBeNull();

    openTab('tasks.viewBacklog');
    expect(screen.getByText('Someday task')).toBeTruthy();
    expect(screen.queryByText('Today task')).toBeNull();
  });

  it('moves between the view tabs with the arrow keys, and keeps only the chosen tab in the Tab order', () => {
    state.tasks = [makeTask(1, 'Today task'), makeTask(3, 'Someday task', { plannedDate: null })];
    render(<TaskList />);
    const today = screen.getByRole('tab', { name: 'tasks.viewToday' });
    expect(today.tabIndex).toBe(0);
    expect(screen.getByRole('tab', { name: 'tasks.viewWeek' }).tabIndex).toBe(-1);

    today.focus();
    fireEvent.keyDown(today, { key: 'ArrowRight' });
    const week = screen.getByRole('tab', { name: 'tasks.viewWeek' });
    expect(week.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(week);
    expect(today.tabIndex).toBe(-1);

    fireEvent.keyDown(week, { key: 'End' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'tasks.viewBacklog' }));
    expect(screen.getByText('Someday task')).toBeTruthy();

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(today);
    expect(today.getAttribute('aria-selected')).toBe('true');
  });

  it('names the energy chips in the edit form as one group', () => {
    state.tasks = [makeTask(1, 'Water plants')];
    render(<TaskList />);
    fireEvent.click(screen.getByRole('button', { name: /^tasks\.editNamed / }));
    const group = screen.getByRole('group', { name: 'tasks.energyLabel' });
    expect(within(group).getAllByRole('button')).toHaveLength(4);
  });

  it('filters by energy level', () => {
    state.tasks = [makeTask(1, 'Easy one', { energyRequired: 'tiny' }), makeTask(2, 'Hard one', { energyRequired: 'high' })];
    render(<TaskList />);
    const energyRow = screen.getByRole('group', { name: 'tasks.filterByEnergy' });
    fireEvent.click(within(energyRow).getByRole('button', { name: 'tasks.energyHigh' }));
    expect(screen.getByText('Hard one')).toBeTruthy();
    expect(screen.queryByText('Easy one')).toBeNull();
  });

  it('does not label a single group of tasks "Chunk 1", but still names the list for screen readers', () => {
    state.tasks = [makeTask(1, 'Only one')];
    render(<TaskList />);
    expect(screen.queryByText(/^tasks\.chunkLabel/)).toBeNull();
    expect(screen.getByRole('list', { name: /^tasks\.chunkLabel/ })).toBeTruthy();
  });

  it('refuses an empty title without saving', async () => {
    render(<TaskList />);
    fireEvent.submit(titleInput().closest('form') as HTMLFormElement);
    expect(await screen.findAllByText('validation.titleRequired')).toHaveLength(1);
    expect(addTask).not.toHaveBeenCalled();
  });

  it('adds a task to today from the Today view and resets the form', async () => {
    render(<TaskList />);
    fireEvent.change(titleInput(), { target: { value: '  Call the bank  ' } });
    fireEvent.submit(titleInput().closest('form') as HTMLFormElement);
    await waitFor(() => expect(addTask).toHaveBeenCalledTimes(1));
    expect(addTask.mock.calls[0][0]).toMatchObject({
      title: 'Call the bank',
      plannedDate: todayKey,
      energyRequired: 'medium',
      implementationIntention: null,
      durationMinutes: 25,
    });
    // The first task in the list gets one more sentence after the usual confirmation.
    expect(showSuccess).toHaveBeenCalledWith('tasks.taskAddedToday win.firstTask.sub');
    expect(track).toHaveBeenCalledWith('task_created', expect.objectContaining({ hasDate: true, isFirstTask: true }));
    await waitFor(() => expect(titleInput().value).toBe(''));
  });

  it('sends a task added from the Backlog view to the backlog', async () => {
    state.tasks = [makeTask(1, 'Existing')];
    render(<TaskList />);
    openTab('tasks.viewBacklog');
    fireEvent.change(titleInput(), { target: { value: 'Later thing' } });
    fireEvent.submit(titleInput().closest('form') as HTMLFormElement);
    await waitFor(() => expect(addTask).toHaveBeenCalledTimes(1));
    expect(addTask.mock.calls[0][0]).toMatchObject({ plannedDate: null });
    expect(showSuccess).toHaveBeenCalledWith('tasks.taskAddedBacklog');
  });

  it('does not call a task the first one while the list is still loading, since the list is empty for everyone then', async () => {
    state.loading = true;
    render(<TaskList />);
    expect(screen.getByText('loading')).toBeTruthy();
    fireEvent.change(titleInput(), { target: { value: 'Call the bank' } });
    fireEvent.submit(titleInput().closest('form') as HTMLFormElement);
    await waitFor(() => expect(addTask).toHaveBeenCalledTimes(1));
    expect(showSuccess.mock.calls, 'toasts shown while loading').toEqual([['tasks.taskAddedToday']]);
    expect(track).toHaveBeenCalledWith('task_created', expect.objectContaining({ isFirstTask: false }));
  });

  it('says on the win card when the task just finished is the first one done in the list', async () => {
    state.tasks = [makeTask(1, 'Put documents by the door'), makeTask(2, 'Someday', { plannedDate: null })];
    render(<TaskList />);
    fireEvent.click(screen.getByRole('checkbox', { name: /tasks\.complete/ }));
    const card = await screen.findByRole('dialog');
    expect(card.textContent, 'win card text').toContain('tasks.firstTaskDone');
    expect(track).toHaveBeenCalledWith('all_done', { count: 1, first: true });
    expect(track).toHaveBeenCalledWith('task_completed', { taskId: 1, first: true });
    // The card carries the sentence, so no toast repeats it.
    expect(showSuccess).not.toHaveBeenCalledWith('tasks.firstTaskDone');
  });

  it('says it in a toast when the first task finished leaves other tasks open for today', async () => {
    state.tasks = [makeTask(1, 'Put documents by the door'), makeTask(2, 'Call the bank'), makeTask(3, 'Water plants')];
    render(<TaskList />);
    fireEvent.click(screen.getAllByRole('checkbox', { name: /tasks\.complete/ })[0]);
    await waitFor(() => expect(showSuccess).toHaveBeenCalledWith('tasks.firstTaskDone'));
    expect(screen.queryByRole('dialog'), 'win card while today is unfinished').toBeNull();
    expect(track).toHaveBeenCalledWith('task_completed', { taskId: 1, first: true });
    expect(track.mock.calls.filter(([name]) => name === 'all_done'), 'all_done events').toEqual([]);
  });

  it('says nothing extra when a task is finished and another one is already done', async () => {
    state.tasks = [makeTask(1, 'Put documents by the door'), makeTask(2, 'Call the bank'), makeTask(3, 'Done last week', { plannedDate: null, status: 'completed' })];
    render(<TaskList />);
    fireEvent.click(screen.getAllByRole('checkbox', { name: /tasks\.complete/ })[0]);
    await waitFor(() => expect(track).toHaveBeenCalledWith('task_completed', { taskId: 1, first: false }));
    expect(showSuccess.mock.calls, 'toasts after a later task is finished').toEqual([]);
  });

  it('keeps the usual win card sentence once another task in the list is already done', async () => {
    state.tasks = [makeTask(1, 'Put documents by the door'), makeTask(2, 'Done last week', { plannedDate: null, status: 'completed' })];
    render(<TaskList />);
    fireEvent.click(screen.getByRole('checkbox', { name: /tasks\.complete/ }));
    const card = await screen.findByRole('dialog');
    expect(card.textContent, 'win card text').toContain('win.allTasksDone.sub');
    expect(card.textContent, 'win card text').not.toContain('firstTaskDone');
    expect(track).toHaveBeenCalledWith('all_done', { count: 1, first: false });
  });

  it('names each card button after its task, so a list of Edit and Delete buttons can be told apart', () => {
    state.tasks = [makeTask(1, 'Water plants'), makeTask(2, 'Call the bank')];
    render(<TaskList />);
    expect(screen.getByRole('button', { name: 'tasks.editNamed {"title":"Call the bank"}' })).toBeTruthy();
    const remove = screen.getByRole('button', { name: 'tasks.deleteNamed {"title":"Water plants"}' });
    expect(remove.textContent).toBe('deleteLabel');
  });

  it('hides a deleted task at once, restores it on undo, and never removes it', () => {
    vi.useFakeTimers();
    state.tasks = [makeTask(1, 'Water plants')];
    render(<TaskList />);
    fireEvent.click(screen.getByRole('button', { name: /^tasks\.deleteNamed / }));
    expect(screen.queryByText('Water plants')).toBeNull();

    const undo = showSuccess.mock.calls[0][1] as { onClick: () => void };
    act(() => undo.onClick());
    expect(screen.getByText('Water plants')).toBeTruthy();
    act(() => vi.advanceTimersByTime(UNDO_WINDOW_MS));
    expect(removeTask).not.toHaveBeenCalled();
  });

  it('removes a deleted task after the undo window', async () => {
    vi.useFakeTimers();
    state.tasks = [makeTask(1, 'Water plants')];
    render(<TaskList />);
    fireEvent.click(screen.getByRole('button', { name: /^tasks\.deleteNamed / }));
    await act(async () => {
      vi.advanceTimersByTime(UNDO_WINDOW_MS);
    });
    expect(removeTask).toHaveBeenCalledWith(1);
  });

  it('deleting the task whose focus timer runs stops that timer, so no hidden timer is left behind', async () => {
    vi.useFakeTimers();
    timer.taskId = 1;
    timer.stopTimer.mockClear();
    try {
      state.tasks = [makeTask(1, 'Water plants'), makeTask(2, 'Call mum')];
      render(<TaskList />);
      fireEvent.click(screen.getAllByRole('button', { name: /^tasks\.deleteNamed / })[1]);
      await act(async () => { vi.advanceTimersByTime(UNDO_WINDOW_MS); });
      expect(timer.stopTimer).not.toHaveBeenCalled(); // another task's delete leaves the timer alone
      fireEvent.click(screen.getByRole('button', { name: /^tasks\.deleteNamed .*Water plants/ }));
      await act(async () => { vi.advanceTimersByTime(UNDO_WINDOW_MS); });
      expect(timer.stopTimer).toHaveBeenCalledTimes(1);
    } finally {
      timer.taskId = null;
    }
  });

  it('limits Today to three tasks until the person asks for all', () => {
    state.tasks = [1, 2, 3, 4, 5].map((id) => makeTask(id, `Task ${id}`));
    render(<TaskList />);
    expect(screen.queryByText('Task 4')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /tasks\.focusModeShowAll/ }));
    expect(screen.getByText('Task 5')).toBeTruthy();
  });

  it('says on Today that unfinished work from earlier days is still there', () => {
    state.tasks = [
      makeTask(1, 'Yesterday', { plannedDate: addDaysToKey(todayKey, -1) }),
      makeTask(2, 'Done last week', { status: 'completed', plannedDate: addDaysToKey(todayKey, -7) }),
      makeTask(3, 'Next week', { plannedDate: addDaysToKey(todayKey, 8) }),
    ];
    render(<TaskList />);
    expect(screen.queryByText('Yesterday')).toBeNull();
    // The empty day does not call itself a clean slate while that task is open.
    expect(screen.getByText('tasks.emptyTodayBodyEarlier')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'tasks.earlierOpen {"count":1}' }));
    expect(screen.getByText('Yesterday')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'tasks.viewUpcoming' }));
  });

  it('stops counting an earlier task the moment it is deleted', () => {
    state.tasks = [makeTask(1, 'Yesterday', { plannedDate: addDaysToKey(todayKey, -1) })];
    render(<TaskList />);
    openTab('tasks.viewBacklog');
    fireEvent.click(screen.getByRole('button', { name: /^tasks\.deleteNamed / }));
    openTab('tasks.viewToday');
    expect(screen.queryByRole('button', { name: /^tasks\.earlierOpen/ })).toBeNull();
  });

  it('leaves work finished on earlier days out of Upcoming until it is asked for', () => {
    state.tasks = [
      makeTask(1, 'Old and done', { status: 'completed', plannedDate: addDaysToKey(todayKey, -9), updatedAt: new Date(Date.now() - 8 * 86_400_000).toISOString() }),
      makeTask(2, 'Still open', { plannedDate: addDaysToKey(todayKey, -9) }),
    ];
    render(<TaskList />);
    openTab('tasks.viewUpcoming');
    expect(screen.queryByText('Old and done')).toBeNull();
    expect(screen.getByText('Still open')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'tasks.showFinished {"count":1}' }));
    expect(screen.getByText('Old and done')).toBeTruthy();
  });

  it('groups the Upcoming view into dated sections', () => {
    state.tasks = [
      makeTask(1, 'Late one', { plannedDate: addDaysToKey(todayKey, -2) }),
      makeTask(2, 'Tomorrow one', { plannedDate: addDaysToKey(todayKey, 1) }),
      makeTask(3, 'Far one', { plannedDate: addDaysToKey(todayKey, 30) }),
    ];
    render(<TaskList />);
    openTab('tasks.viewUpcoming');
    const labels = screen.getAllByText(/^tasks\.section/).map((node) => node.textContent);
    expect(labels).toEqual(['tasks.sectionOverdue', 'tasks.sectionTomorrow', 'tasks.sectionLater']);
    fireEvent.click(screen.getByLabelText(/tasks\.complete .*Late one/));
    expect(toggleTaskStatus).toHaveBeenCalledWith(1);
  });

  it('saves an edit with the changed title', async () => {
    state.tasks = [makeTask(1, 'Old title')];
    render(<TaskList />);
    fireEvent.click(screen.getByRole('button', { name: /^tasks\.editNamed / }));
    const input = screen.getByDisplayValue('Old title');
    fireEvent.change(input, { target: { value: 'New title' } });
    fireEvent.click(screen.getByRole('button', { name: 'saveLabel' }));
    await waitFor(() => expect(updateTaskDetails).toHaveBeenCalledTimes(1));
    expect(updateTaskDetails.mock.calls[0]).toEqual([1, expect.objectContaining({ title: 'New title', plannedDate: todayKey })]);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'saveLabel' })).toBeNull());
  });

  it('shows focus time only once at least 30 seconds were logged', () => {
    state.tasks = [
      makeTask(1, 'Short', { timeLog: [{ type: 'focus', actualSeconds: 20, completed: false }] }),
      makeTask(2, 'Long', {
        timeLog: [
          { type: 'focus', actualSeconds: 1500, completed: true },
          { type: 'short-break', actualSeconds: 300, completed: true },
        ],
      }),
    ];
    render(<TaskList />);
    const focusLines = screen.getAllByText(/🕐/).map((node) => node.textContent);
    expect(focusLines).toEqual(['🕐 25m · 1 tasks.timerSessionSingular']);
  });

  it('marks the first unfinished step as the place to start', () => {
    state.tasks = [
      makeTask(1, 'Steps', {
        subtasks: [
          { label: 'One', done: true },
          { label: 'Two', done: false },
        ],
        completedSteps: 1,
        totalSteps: 2,
      }),
    ];
    render(<TaskList />);
    const marker = screen.getByText(/tasks\.startHere/);
    expect(marker.closest('li')?.textContent).toContain('Two');
    fireEvent.click(within(marker.closest('li') as HTMLElement).getByRole('checkbox'));
    expect(toggleSubtask).toHaveBeenCalledWith(1, 1);
  });

  it('focuses the title field when "n" is pressed outside a field', () => {
    render(<TaskList />);
    const input = titleInput();
    input.scrollIntoView = vi.fn();
    fireEvent.keyDown(window, { key: 'n' });
    expect(document.activeElement).toBe(input);
  });

  it.each([['full', 'smooth'], ['reduced', 'instant'], ['off', 'instant']])('scrolls to the title field the way the motion setting says (%s: %s)', (mode, behavior) => {
    document.documentElement.setAttribute('data-motion', mode);
    try {
      render(<TaskList />);
      const input = titleInput();
      const scrollIntoView = vi.fn();
      input.scrollIntoView = scrollIntoView;
      fireEvent.keyDown(window, { key: 'n' });
      expect(scrollIntoView).toHaveBeenCalledWith({ behavior, block: 'center' });
    } finally {
      document.documentElement.removeAttribute('data-motion');
    }
  });
});

describe('TaskList editing and filtering', () => {
  const openEdit = (title: string) => fireEvent.click(screen.getByRole('button', { name: `tasks.editNamed {"title":"${title}"}` }));

  it('puts focus in the title when editing starts, and back on Edit when it closes', async () => {
    state.tasks = [makeTask(1, 'Water plants')];
    render(<TaskList />);
    openEdit('Water plants');
    const field = screen.getByDisplayValue('Water plants');
    expect(document.activeElement).toBe(field);
    fireEvent.click(screen.getByRole('button', { name: 'cancelLabel' }));
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('tasks.editNamed {"title":"Water plants"}'));
  });

  it('closes the editor with Escape without saving', () => {
    state.tasks = [makeTask(1, 'Water plants')];
    render(<TaskList />);
    openEdit('Water plants');
    fireEvent.keyDown(screen.getByDisplayValue('Water plants'), { key: 'Escape' });
    expect(screen.queryByDisplayValue('Water plants')).toBeNull();
    expect(updateTaskDetails).not.toHaveBeenCalled();
  });

  it('says an empty title is required once, not twice', () => {
    state.tasks = [makeTask(1, 'Water plants')];
    render(<TaskList />);
    openEdit('Water plants');
    fireEvent.change(screen.getByDisplayValue('Water plants'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'saveLabel' }));
    expect(screen.getAllByText('validation.titleRequired')).toHaveLength(1);
    expect(updateTaskDetails).not.toHaveBeenCalled();
  });

  it('can edit a task from the Upcoming view', () => {
    state.tasks = [makeTask(1, 'Water plants')];
    render(<TaskList />);
    fireEvent.click(screen.getByRole('tab', { name: 'tasks.viewUpcoming' }));
    openEdit('Water plants');
    expect(screen.getByDisplayValue('Water plants')).toBeTruthy();
  });

  it('does not call the day a clean slate when the energy filter hides its tasks', () => {
    state.tasks = [makeTask(1, 'Easy one', { energyRequired: 'tiny' })];
    render(<TaskList />);
    const energyRow = screen.getByRole('group', { name: 'tasks.filterByEnergy' });
    fireEvent.click(within(energyRow).getByRole('button', { name: 'tasks.energyHigh' }));
    expect(screen.queryByText('tasks.emptyTodayHeadline')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'tasks.showAllEnergy' }));
    expect(screen.getByText('Easy one')).toBeTruthy();
  });

  it('does not offer to show all energy levels when only hidden finished tasks are left', () => {
    state.tasks = [makeTask(1, 'Done last week', { status: 'completed', plannedDate: addDaysToKey(todayKey, -7), updatedAt: '2020-01-01T12:00:00.000Z' })];
    render(<TaskList />);
    fireEvent.click(screen.getByRole('tab', { name: 'tasks.viewUpcoming' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'tasks.filterByEnergy' })).getByRole('button', { name: 'tasks.energyHigh' }));
    expect(screen.queryByRole('button', { name: 'tasks.showAllEnergy' })).toBeNull();
  });
});
