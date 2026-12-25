import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SectionCard from '../../../components/SectionCard.jsx';
import Celebration from '../../../components/Celebration';
import EmptyStateAction from '../../../components/EmptyStateAction';
import { useTheme } from '../../../core/context/ThemeContext';
import { useTaskTimer } from '../../../core/context/TaskTimerContext';
import { calibrationSamples } from '../../timetracking/trackedTime';
import { useTimeTracker } from '../../timetracking/TimeTrackerContext';
import { useToast } from '../../../core/context/ToastContext';
import { useClock, getLocalDateKey } from '../../../core/hooks/useClock';
import { track, Events } from '../../../core/analytics';
import { listState, useScreenState } from '../../../core/analytics/useScreenState';
import useTasks from '../hooks/useTasks';
import { controlStyle } from './taskStyles';
import { readSuggestionLog, recordSuggestion, typedEstimateById } from '../../planning/suggestionLog';
import { useTaskDraft, type NewTaskInput } from '../hooks/useTaskDraft';
import { useDeferredDelete, UNDO_WINDOW_MS } from '../hooks/useDeferredDelete';
import { useNewTaskShortcut } from '../hooks/useTaskListEffects';
import { chunkTasks } from '../utils/taskForm';
import {
  addDaysToKey,
  filterTasksByView, finishedEarlier, openEarlier,
  groupUpcomingTasks,
  isFirstCompletion,
  todayWinCount,
  type EnergyFilter,
  type UpcomingGroup,
  type ViewFilter,
} from '../utils/taskViews';
import TaskComposer from './TaskComposer';
import TaskViewControls from './TaskViewControls';
import FocusModeBanner from './FocusModeBanner';
import FocusArea from './FocusArea';
import TaskCard from './TaskCard';
import TaskEditForm from './TaskEditForm';
import { useReturnFocus } from '../../../core/hooks/useReturnFocus';
import UpcomingTaskList from './UpcomingTaskList';
import RecurringStatusToggle from './RecurringStatusToggle';
import TaskHelp from './TaskHelp';
import type { ChecklistTask, TaskActions } from './taskActions';
import { shortTitle } from '../utils/titleLimits';

/** Today shows at most this many tasks until the person asks for all, to reduce visual load. */
const FOCUS_MODE_LIMIT = 3;
/** Timer-based pomodoros use their own length; new tasks keep the historical default. */
const DEFAULT_TASK_MINUTES = 25;

type Translate = ReturnType<typeof useTranslation>['t'];

/** Upcoming and Backlog hold back what was finished on earlier days until it is asked for. */
const splitFinished = <T extends Parameters<typeof finishedEarlier>[0]>(tasks: T[], view: ViewFilter, todayKey: string, showAll: boolean) => {
  if (view !== 'backlog' && view !== 'upcoming') return { filteredTasks: tasks, finishedCount: 0 };
  // One pass each: a year of finished tasks made "is it in the finished list" cost millions of comparisons a draw.
  const rest = tasks.filter((task) => !finishedEarlier(task, todayKey));
  return { filteredTasks: showAll ? tasks : rest, finishedCount: tasks.length - rest.length };
};

/** True when dropping the energy filter would actually show something: finished tasks kept out of sight do not count. */
const energyHidesAll = (tasks: ChecklistTask[], view: ViewFilter, energy: EnergyFilter, todayKey: string, showFinished: boolean) =>
  energy !== 'all' && splitFinished(filterTasksByView(tasks, view, 'all', todayKey), view, todayKey, showFinished).filteredTasks.length > 0;

const FinishedToggle: React.FC<{ count: number; shown: boolean; onToggle: () => void }> = ({ count, shown, onToggle }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  if (!count) return null;
  return (
    <button type="button" aria-expanded={shown} onClick={onToggle} style={{ ...controlStyle(theme), minHeight: 44, justifySelf: 'start' }}>
      {shown ? t('tasks.hideFinished') : t('tasks.showFinished', { count })}
    </button>
  );
};

/**
 * Today only lists what is planned for today, so yesterday's unfinished task dropped out of sight and Today could
 * call that a clean slate. One plain line says it is there, without moving or marking anything.
 */
const EarlierOpenHint: React.FC<{ view: ViewFilter; tasks: Parameters<typeof openEarlier>[0]; todayKey: string; onShow: () => void }> = ({ view, tasks, todayKey, onShow }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const count = view === 'today' ? openEarlier(tasks, todayKey) : 0;
  if (!count) return null;
  return (
    <button type="button" onClick={onShow} style={{ ...controlStyle(theme), minHeight: 44, justifySelf: 'start', textAlign: 'start' }}>
      {t('tasks.earlierOpen', { count })}
    </button>
  );
};

/** The line that was pressed goes away with the view, so keyboard focus moves to the tab now selected. */
const showUpcoming = (setView: (view: ViewFilter) => void) => {
  document.getElementById('task-view-upcoming')?.focus();
  setView('upcoming');
};

const addedMessage = (t: Translate, plannedDate: string | null, todayKey: string) => {
  if (plannedDate === todayKey) return t('tasks.taskAddedToday', 'Added to Today.');
  return plannedDate ? t('tasks.taskAddedScheduled', 'Task added.') : t('tasks.taskAddedBacklog', 'Added to Backlog.');
};

/** Said when the task checked off is the first finished one in the list: on the win card, or as a toast otherwise. */
const firstDoneMessage = (t: Translate) =>
  t('tasks.firstTaskDone', "That's the first task you've checked off in your list. You wrote it down, then you did it.");

/** The win card's second line: its usual sentence, or the first-finished one. Kept out of TaskList for its complexity. */
const winSublabel = (t: Translate, first: boolean) => (first ? firstDoneMessage(t) : undefined);

/** Said instead of the card when Gamification is off. */
const quietWin = (t: Translate, first: boolean) => (first ? firstDoneMessage(t) : t('win.allTasksDone.sub'));

/** The very first task gets one more, unannounced sentence after the usual confirmation. */
const firstAddedMessage = (t: Translate, added: string) =>
  `${added} ${t('win.firstTask.sub', "It's written down now, so you don't have to hold it in your head.")}`;

type ChunkProps = { tasks: ChecklistTask[]; index: number; showLabel: boolean; editingTaskId: number | null; actions: TaskActions };

/** A small group of tasks, so long lists read as a few manageable pieces. */
const TaskChunk: React.FC<ChunkProps> = ({ tasks, index, showLabel, editingTaskId, actions }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const label = t('tasks.chunkLabel', { index: index + 1 });
  return (
    <div
      style={{
        border: `1px solid ${theme.colors.border}`,
        borderRadius: theme.shape.radiusMd,
        padding: `${theme.spacing.md}px`,
        backgroundColor: theme.colors.surface,
      }}
    >
      {showLabel ? <p style={{ margin: '0 0 0.5rem', color: theme.colors.muted, fontWeight: 600 }}>{label}</p> : null}
      <div role="list" aria-label={label} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '0.75rem' }}>
        {tasks.map((task) => (
          <div key={task.id} role="listitem">
            {editingTaskId === task.id ? <TaskEditForm task={task} actions={actions} /> : <TaskCard task={task} actions={actions} />}
          </div>
        ))}
      </div>
    </div>
  );
};

/** The way out of an energy filter that hides everything; null when it is not doing that. */
const showAllAction = (hidden: boolean, setEnergy: (energy: EnergyFilter) => void) => (hidden ? () => setEnergy('all') : null);

type EmptyProps = { view: ViewFilter; hasEarlier: boolean; onShowAllEnergy: (() => void) | null; onAddForToday: () => void; onAdd: () => void };

const EmptyTaskList: React.FC<EmptyProps> = ({ view, hasEarlier, onShowAllEnergy, onAddForToday, onAdd }) => {
  const { t } = useTranslation();
  // The energy filter is hiding tasks that are there, so this is not an empty day.
  if (onShowAllEnergy) {
    return (
      <EmptyStateAction
        emoji="🔋"
        headline={t('tasks.emptyEnergyHeadline')}
        body={t('tasks.emptyEnergyBody')}
        ctaLabel={t('tasks.showAllEnergy')}
        onCta={onShowAllEnergy}
      />
    );
  }
  if (view === 'today') {
    return (
      <EmptyStateAction
        emoji="✅"
        headline={t('tasks.emptyTodayHeadline', 'Nothing scheduled for today.')}
        body={hasEarlier ? t('tasks.emptyTodayBodyEarlier') : t('tasks.emptyTodayBody', "That's a clean slate. Add one task you want to get done today — even one small win moves the needle.")}
        ctaLabel={t('tasks.emptyTodayCta', '+ Add a task for today')}
        onCta={onAddForToday}
      />
    );
  }
  return (
    <EmptyStateAction
      emoji="📋"
      headline={t('tasks.empty', 'No tasks yet.')}
      body={t('tasks.emptyBody', 'Start with the one thing that would make today feel like a win. Break it into steps if it feels big.')}
      ctaLabel={t('tasks.emptyCta', '+ Add your first task')}
      onCta={onAdd}
    />
  );
};

type BodyProps = {
  loading: boolean;
  hasEarlier: boolean;
  onShowAllEnergy: (() => void) | null;
  view: ViewFilter;
  visibleTasks: ChecklistTask[];
  upcomingGroups: Record<UpcomingGroup, ChecklistTask[]> | null;
  editingTaskId: number | null;
  actions: TaskActions;
  onAddForToday: () => void;
  onAdd: () => void;
};

const TaskListBody: React.FC<BodyProps> = ({ loading, hasEarlier, onShowAllEnergy, view, visibleTasks, upcomingGroups, editingTaskId, actions, onAddForToday, onAdd }) => {
  const { t } = useTranslation();
  const chunks = useMemo(() => chunkTasks(visibleTasks), [visibleTasks]);
  if (loading) return <p>{t('loading')}</p>;
  if (!visibleTasks.length) return <EmptyTaskList view={view} hasEarlier={hasEarlier} onShowAllEnergy={onShowAllEnergy} onAddForToday={onAddForToday} onAdd={onAdd} />;
  if (upcomingGroups) return <UpcomingTaskList groups={upcomingGroups} editingTaskId={editingTaskId} actions={actions} onAddTask={onAdd} />;
  return (
    <>
      {chunks.map((group, index) => (
        <TaskChunk key={`chunk-${index.toString()}`} tasks={group} index={index} showLabel={chunks.length > 1} editingTaskId={editingTaskId} actions={actions} />
      ))}
    </>
  );
};

/** Undo-able delete wired to a toast. */
const useTaskDelete = (removeTask: (id: number) => Promise<boolean>, t: Translate) => {
  const { success: showSuccess } = useToast();
  const titles = useRef(new Map<number, string>());
  const offerUndo = useCallback(
    (id: number, undo: () => void) => {
      showSuccess(t('tasks.deleted', { title: shortTitle(titles.current.get(id)) }), { label: t('tasks.undoDelete'), onClick: undo }, UNDO_WINDOW_MS);
    },
    [showSuccess, t]
  );
  const { hiddenIds, scheduleDelete } = useDeferredDelete({ remove: removeTask, offerUndo });
  const remove = useCallback(
    (id: number, title: string) => {
      titles.current.set(id, title);
      scheduleDelete(id);
    },
    [scheduleDelete]
  );
  return { hiddenIds, remove, showSuccess };
};

// A deleted task takes its focus timer with it, or the timer would run on with no card to show or stop it.
const useRemoveWithTimer = (removeTask: (id: number) => Promise<boolean>, timer: { taskId: number } | null, stopTimer: () => void) => {
  const timerTaskRef = useRef<number | null>(null);
  timerTaskRef.current = timer ? timer.taskId : null;
  return useCallback(
    async (id: number) => {
      const removed = await removeTask(id);
      if (removed && timerTaskRef.current === id) stopTimer();
      return removed;
    },
    [removeTask, stopTimer]
  );
};

const TaskList: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const { tasks, loading, toggleTaskStatus, toggleSubtask, addTask, updateTaskDetails, removeTask, refreshTasks } = useTasks();
  const { activeTimer, startTask, stopTimer, settings, version: timerVersion } = useTaskTimer();
  const removeTaskAndTimer = useRemoveWithTimer(removeTask, activeTimer, stopTimer);
  const { version: trackedVersion } = useTimeTracker();
  const { dateKey: todayKey } = useClock(i18n.language);
  const titleRef = useRef<HTMLInputElement>(null);

  const [viewFilter, setViewFilter] = useState<ViewFilter>('today');
  const [energyFilter, setEnergyFilter] = useState<EnergyFilter>('all');
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [focusModeExpanded, setFocusModeExpanded] = useState(false);
  useReturnFocus(editingTaskId, 'data-edit-task');
  // The win card for finishing today; `first` when the task checked off is the first one finished in the list.
  // A first finished task that does not close out today gets its sentence as a toast instead.
  const [win, setWin] = useState<{ first: boolean } | null>(null);

  const draft = useTaskDraft({ t, viewFilter, todayKey });
  const { hiddenIds, remove, showSuccess } = useTaskDelete(removeTaskAndTimer, t);
  useNewTaskShortcut(titleRef);
  // Time saved by the focus timer, the tracker bar or an editor lands in the database; reload so the cards show it.
  useEffect(() => {
    if (trackedVersion > 0 || timerVersion > 0) void refreshTasks();
  }, [trackedVersion, timerVersion, refreshTasks]);
  const estimateSamples = useMemo(() => calibrationSamples(tasks, typedEstimateById(readSuggestionLog())), [tasks]);

  const formatter = useMemo(() => new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric' }), [i18n.language]);
  const [showFinished, setShowFinished] = useState(false);
  const inView = useMemo(
    () => filterTasksByView(tasks.filter((task) => !hiddenIds.has(task.id)), viewFilter, energyFilter, todayKey),
    [tasks, hiddenIds, viewFilter, energyFilter, todayKey]
  );
  const { filteredTasks, finishedCount } = useMemo(() => splitFinished(inView, viewFilter, todayKey, showFinished), [inView, viewFilter, todayKey, showFinished]);
  const upcomingGroups = useMemo(
    () => (viewFilter === 'upcoming' ? groupUpcomingTasks(filteredTasks, todayKey) : null),
    [filteredTasks, todayKey, viewFilter]
  );
  const isFocusMode = viewFilter === 'today' && filteredTasks.length > FOCUS_MODE_LIMIT;
  const visibleTasks = useMemo(
    () => (isFocusMode && !focusModeExpanded ? filteredTasks.slice(0, FOCUS_MODE_LIMIT) : filteredTasks),
    [filteredTasks, focusModeExpanded, isFocusMode]
  );
  // Only the Upcoming view lists rows directly; the other views nest their own lists inside labelled chunks.
  const isUpcomingList = !loading && upcomingGroups !== null && visibleTasks.length > 0;
  const hiddenByEnergy = energyHidesAll(tasks.filter((task) => !hiddenIds.has(task.id)), viewFilter, energyFilter, todayKey, showFinished);
  // What the list shows now: nothing yet (still loading), no task, or at least one.
  const listed = listState(loading, visibleTasks.length);
  useScreenState('tasks', listed);

  const toggle = useCallback(
    async (taskId: number) => {
      await toggleTaskStatus(taskId);
      // Checked against the list as it was before this toggle landed.
      setTimeout(() => {
        const count = todayWinCount(tasks, taskId, getLocalDateKey());
        const first = isFirstCompletion(tasks, taskId);
        if (count > 0) {
          track(Events.ALL_TODAY_TASKS_DONE, { count, first });
          setWin({ first });
        } else if (first) {
          showSuccess(firstDoneMessage(t));
        }
        track(Events.TASK_COMPLETED, { taskId, first });
      }, 100);
    },
    [tasks, toggleTaskStatus, showSuccess, t]
  );

  const saveEdit = useCallback(
    async (taskId: number, updates: Parameters<TaskActions['saveEdit']>[1]) => {
      const updated = await updateTaskDetails(taskId, updates);
      if (updated) setEditingTaskId(null);
      return Boolean(updated);
    },
    [updateTaskDetails]
  );

  const actions: TaskActions = {
    toggle,
    toggleSubtask,
    startEditing: setEditingTaskId,
    remove,
    startTimer: startTask,
    saveEdit,
    cancelEdit: () => setEditingTaskId(null),
    activeTimerTaskId: activeTimer?.taskId ?? null,
    focusMinutes: settings.focusMinutes,
    formatDate: (date) => formatter.format(date),
    estimateSamples,
  };

  const createTask = async (input: NewTaskInput) => {
    // An empty list only means "no tasks yet" once it has loaded; while loading it is empty for everyone.
    const isFirstTask = !loading && tasks.length === 0;
    const created = await addTask({ ...input, durationMinutes: DEFAULT_TASK_MINUTES });
    if (!created) return;
    if (input.estimateSuggestion) recordSuggestion(created.id, input.estimateSuggestion);
    track(Events.TASK_CREATED, {
      withSubtasks: input.subtasks.length > 0,
      energy: input.energyRequired,
      hasDate: Boolean(input.plannedDate),
      isFirstTask,
    });
    const added = addedMessage(t, input.plannedDate, todayKey);
    showSuccess(isFirstTask ? firstAddedMessage(t, added) : added);
    draft.reset();
  };

  const submitDraft = () => {
    const input = draft.submit();
    if (input) void createTask(input);
  };

  const focusTitle = () => titleRef.current?.focus();
  const addForToday = () => {
    focusTitle();
    draft.setPlannedDate(todayKey);
  };

  return (
    <SectionCard
      title={t('tasks.title')}
      subtitle={t('tasks.description', '')}
      badge={<TaskHelp topic="section" />}
    >
      <TaskComposer draft={draft} todayKey={todayKey} tomorrowKey={addDaysToKey(todayKey, 1)} titleRef={titleRef} onSubmit={submitDraft} estimateSamples={estimateSamples}>
        <RecurringStatusToggle />
      </TaskComposer>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: `${theme.spacing.lg}px` }}>
        <TaskViewControls view={viewFilter} onViewChange={setViewFilter} energy={energyFilter} onEnergyChange={setEnergyFilter} />
        {isFocusMode && (
          <FocusModeBanner
            limit={FOCUS_MODE_LIMIT}
            total={filteredTasks.length}
            expanded={focusModeExpanded}
            onToggle={() => setFocusModeExpanded((prev) => !prev)}
          />
        )}
        <div role={isUpcomingList ? 'list' : undefined} aria-label={isUpcomingList ? t('tasks.chunkedListAria') : undefined} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '1rem' }}>
          <TaskListBody
            loading={loading}
            view={viewFilter}
            visibleTasks={visibleTasks}
            upcomingGroups={upcomingGroups}
            editingTaskId={editingTaskId}
            actions={actions}
            hasEarlier={openEarlier(tasks, todayKey) > 0}
            onShowAllEnergy={showAllAction(hiddenByEnergy, setEnergyFilter)}
            onAddForToday={addForToday}
            onAdd={focusTitle}
          />
        </div>
        <EarlierOpenHint view={viewFilter} tasks={tasks.filter((task) => !hiddenIds.has(task.id))} todayKey={todayKey} onShow={() => showUpcoming(setViewFilter)} />
        <FinishedToggle count={finishedCount} shown={showFinished} onToggle={() => setShowFinished((open) => !open)} />
        <FocusArea timerRunning={Boolean(activeTimer)} focusMinutes={settings.focusMinutes} tasksListed={listed === 'has_items'} />
      </div>
      {win && (
        <Celebration
          quiet={quietWin(t, win.first)}
          type="all_tasks_done"
          label={t('tasks.allTodayDone', 'All {{count}} tasks done today', { count: filteredTasks.length })}
          sublabel={winSublabel(t, win.first)}
          onClose={() => setWin(null)}
        />
      )}
    </SectionCard>
  );
};

export default TaskList;
