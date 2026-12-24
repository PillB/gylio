import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../core/context/ThemeContext';
import useDB from '../../core/hooks/useDB';
import { useOnDataChanged } from '../../core/hooks/useOnDataChanged';
import { track, Events } from '../../core/analytics';
import useTasks from '../tasks/hooks/useTasks';
import DayPlanCard from '../planning/DayPlanCard';
import { inCents } from '../budget/utils/budgetTotals';
import type { ThemeTokens } from '../../core/themes';
import { openEarlier } from '../tasks/utils/taskViews';
import { nextEventToday } from './nextEvent';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface Task {
  id: number;
  title: string;
  status: string;
  priority?: 'high' | 'medium' | 'low' | string;
  dueDate?: string | null;
  plannedDate?: string | null;
  subtasks?: unknown[];
  focusPresetMinutes?: number | null;
  estimateMin?: number | null;
}

interface CalendarEvent {
  id: number | string;
  title: string;
  startDate: string; // ISO string stored by useDB
  endDate?: string | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const PRIORITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };

function priorityScore(task: Task): number {
  const p = PRIORITY_ORDER[task.priority ?? 'low'] ?? 2;
  const due = task.dueDate
    ? new Date(task.dueDate).getTime()
    : task.plannedDate
      ? new Date(task.plannedDate).getTime()
      : Infinity;
  return p * 1e15 + (due === Infinity ? 1e14 : due);
}

// A bare YYYY-MM-DD is a local day; new Date() alone would read it as UTC midnight,
// which is the previous day west of Greenwich (e.g. Lima, UTC-5).
function parseScheduled(value: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00`) : new Date(value);
}

function isTaskToday(task: Task, todayKey: string): boolean {
  const scheduled = task.plannedDate ?? task.dueDate;
  if (!scheduled) return false;
  // A bare YYYY-MM-DD is already a local day; new Date() would read it as UTC midnight
  // and shift it to the previous day west of Greenwich (e.g. Lima, UTC-5).
  if (/^\d{4}-\d{2}-\d{2}$/.test(scheduled)) return scheduled === todayKey;
  try {
    return getLocalDateKey(new Date(scheduled)) === todayKey;
  } catch {
    return false;
  }
}

function isIncomplete(task: Task): boolean {
  return task.status !== 'done' && task.status !== 'completed';
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

interface PanelProps {
  title: string;
  icon: string;
  children: React.ReactNode;
  theme: ReturnType<typeof useTheme>['theme'];
}

const Panel: React.FC<PanelProps> = ({ title, icon, children, theme }) => (
  <section
    aria-label={title}
    style={{
      background: theme.colors.surface,
      borderRadius: theme.shape.radiusMd ?? 12,
      boxShadow: theme.shadow.md ?? '0 2px 8px rgba(0,0,0,0.10)',
      padding: theme.spacing.lg,
      marginBottom: theme.spacing.md,
    }}
  >
    <h3
      style={{
        margin: `0 0 ${theme.spacing.sm}px`,
        fontSize: '0.8125rem',
        fontWeight: 700,
        color: theme.colors.muted,
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
        display: 'flex',
        alignItems: 'center',
        gap: theme.spacing.xs,
        fontFamily: theme.typography?.body?.family,
      }}
    >
      <span aria-hidden="true">{icon}</span> {title}
    </h3>
    {children}
  </section>
);

interface TaskRowProps {
  task: Task;
  onComplete: (id: number) => void;
  theme: ReturnType<typeof useTheme>['theme'];
}

const TaskRow: React.FC<TaskRowProps> = ({ task, onComplete, theme }) => {
  const { t, i18n } = useTranslation();
  const isDone = !isIncomplete(task);

  const priorityColors: Record<string, string> = {
    high: theme.colors.error,
    medium: theme.colors.warning,
    low: theme.colors.success,
  };
  const dotColor = priorityColors[task.priority ?? 'low'] ?? theme.colors.muted;

  const checkboxId = `dcc-task-${task.id}`;

  return (
    <li
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: theme.spacing.sm,
        padding: `${theme.spacing.sm}px 0`,
        borderBottom: `1px solid ${theme.colors.border}`,
        opacity: isDone ? 0.5 : 1,
        transition: 'opacity 0.2s ease',
      }}
    >
      {/* Priority dot */}
      <span
        aria-hidden="true"
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          backgroundColor: dotColor,
          flexShrink: 0,
        }}
      />

      {/* Native checkbox for maximum keyboard / AT compatibility */}
      <input
        id={checkboxId}
        type="checkbox"
        checked={isDone}
        onChange={() => onComplete(task.id)}
        aria-label={t('dailyMode.completeTaskAria', 'Mark "{{title}}" as complete', {
          title: task.title,
        })}
        style={{ cursor: 'pointer', width: 18, height: 18, flexShrink: 0 }}
      />

      <label
        htmlFor={checkboxId}
        style={{
          flex: 1,
          // A long word or link in a title wraps inside the row instead of running off the screen.
          minWidth: 0,
          overflowWrap: 'anywhere',
          cursor: 'pointer',
          textDecoration: isDone ? 'line-through' : 'none',
          color: theme.colors.text,
          fontSize: '1rem',
          fontWeight: task.priority === 'high' ? 600 : 400,
          fontFamily: theme.typography?.body?.family,
        }}
      >
        {task.title}
      </label>

      {(task.dueDate ?? task.plannedDate) && (
        <span
          style={{
            fontSize: '0.75rem',
            color: theme.colors.muted,
            whiteSpace: 'nowrap',
            fontFamily: theme.typography?.body?.family,
          }}
        >
          {parseScheduled((task.dueDate ?? task.plannedDate) as string).toLocaleDateString(i18n.language, {
            month: 'short',
            day: 'numeric',
          })}
        </span>
      )}
    </li>
  );
};

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

interface DailyCommandCenterProps {
  onExitSimplified: () => void;
}

/** Today's Focus lists today only, so unfinished work from earlier days gets one plain line. */
const EarlierOpenLine: React.FC<{ count: number }> = ({ count }) => {
  const { t } = useTranslation();
  return count ? <p style={{ margin: '0 0 0.5rem', fontSize: '0.95rem' }}>{t('dailyMode.earlierOpen', { count })}</p> : null;
};

const NoTasksToday: React.FC<{ earlierOpen: number; theme: ThemeTokens }> = ({ earlierOpen, theme }) => {
  const { t } = useTranslation();
  if (earlierOpen) return null;
  return (
    <p style={{ color: theme.colors.muted, margin: 0, fontSize: '0.95rem', fontFamily: theme.typography?.body?.family }}>
      {t('dailyMode.noTasks', 'No tasks scheduled for today. Enjoy the breathing room! 🌿')}
    </p>
  );
};

const DailyCommandCenter: React.FC<DailyCommandCenterProps> = ({ onExitSimplified }) => {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();

  const now = new Date();
  const todayKey = getLocalDateKey(now);

  const { ready, getTasks, getEvents, getBudgets, getTransactions } = useDB();
  // Same completion path as the Tasks screen: writes 'completed', awards points and the task streak.
  const { toggleTaskStatus } = useTasks();

  const [tasks, setTasks] = useState<Task[]>([]);
  const [planTasks, setPlanTasks] = useState<Task[]>([]);
  const [earlierOpen, setEarlierOpen] = useState(0);
  const [nextEvent, setNextEvent] = useState<CalendarEvent | null>(null);
  const [budgetNudge, setBudgetNudge] = useState<{
    category: string;
    remaining: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  // ── Data loading ──────────────────────────────────────────────────────────

  const loadData = useCallback(async (quiet = false) => {
    if (!ready) return;
    if (!quiet) setLoading(true);
    try {
      // ── Tasks: top-3 incomplete today tasks sorted by priority then due date
      const allTasks = await getTasks();
      const todayTasks = allTasks.filter(
        (task) => isIncomplete(task) && isTaskToday(task, todayKey),
      );
      const sorted = [...todayTasks].sort((a, b) => priorityScore(a) - priorityScore(b));
      setTasks(sorted.slice(0, 3));
      setPlanTasks(sorted);
      setEarlierOpen(openEarlier(allTasks, todayKey));

      // ── Next calendar event today, or the one going on
      setNextEvent(nextEventToday(await getEvents(), new Date()));

      // ── Budget nudge: this month's category with highest (plannedAmount - spent)
      const budgets = await getBudgets();
      const transactions = await getTransactions();

      // Budgets and transactions are keyed by local "YYYY-MM" (see getDefaultBudgetMonth).
      const monthKey = todayKey.slice(0, 7);
      const currentBudget = budgets.find((budget) => budget.month === monthKey);

      // Build spent map for this month: categoryName → total spent
      const monthSpent: Record<string, number> = {};
      for (const tx of transactions) {
        if (tx.budgetMonth !== monthKey) continue;
        monthSpent[tx.categoryName] = inCents((monthSpent[tx.categoryName] ?? 0) + tx.amount);
      }

      let bestCategory: string | null = null;
      let bestRemaining = -Infinity;

      for (const cat of currentBudget?.categories ?? []) {
        const spent = monthSpent[cat.name] ?? 0;
        const remaining = inCents((cat.plannedAmount ?? 0) - spent);
        if (remaining > bestRemaining) {
          bestRemaining = remaining;
          bestCategory = cat.name;
        }
      }

      if (bestCategory !== null && bestRemaining > 0) {
        setBudgetNudge({ category: bestCategory, remaining: bestRemaining });
      } else {
        setBudgetNudge(null);
      }
    } catch (err) {
      console.error('[DailyCommandCenter] loadData error', err);
    } finally {
      setLoading(false);
    }
  }, [ready, todayKey, getTasks, getEvents, getBudgets, getTransactions]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Changes that arrive from the account or another tab: reload without the loading state.
  useOnDataChanged(() => {
    loadData(true);
  });

  // ── Complete task ─────────────────────────────────────────────────────────

  const handleComplete = useCallback(
    async (taskId: number) => {
      // Daily Mode only completes: toggleTaskStatus would reopen an already-ticked task.
      const current = tasks.find((t) => t.id === taskId);
      if (!current || !isIncomplete(current)) return;
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, status: 'completed' } : t)),
      );
      // Says 'completed' rather than flipping: this screen's copy is the one the person just saw.
      const saved = await toggleTaskStatus(taskId, 'completed');
      if (!saved) {
        // Nothing was stored: show the task as open again instead of a completion a reload would undo.
        setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: current.status } : t)));
        return;
      }
      track(Events.DAILY_MODE_TASK_COMPLETED, { taskId });
    },
    [tasks, toggleTaskStatus],
  );

  // ── Exit ──────────────────────────────────────────────────────────────────

  const handleExit = useCallback(() => {
    track(Events.DAILY_MODE_EXITED, { from: 'DailyCommandCenter' });
    onExitSimplified();
  }, [onExitSimplified]);

  // ── Derived display values ────────────────────────────────────────────────

  const dateLabel = useMemo(
    () =>
      new Date(`${todayKey}T00:00`).toLocaleDateString(i18n.language, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      }),
    [todayKey, i18n.language],
  );

  const eventTimeLabel = useMemo(() => {
    if (!nextEvent) return '';
    try {
      return new Date(nextEvent.startDate).toLocaleTimeString(i18n.language, {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }, [nextEvent, i18n.language]);

  // ── Render ────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={t('dailyMode.loading', 'Loading Daily Command Center…')}
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '60vh',
          color: theme.colors.muted,
          fontSize: '1.1rem',
          fontFamily: theme.typography?.body?.family,
        }}
      >
        {t('dailyMode.loading', 'Loading…')}
      </div>
    );
  }

  return (
    <section
      aria-label={t('dailyMode.ariaMain', 'Daily Command Center')}
      style={{
        maxWidth: 560,
        margin: '0 auto',
        padding: `${theme.spacing.xl}px ${theme.spacing.md}px`,
      }}
    >
      {/* ── Header ── */}
      <header style={{ marginBottom: theme.spacing.lg }}>
        <p
          style={{
            margin: 0,
            fontSize: '0.8125rem',
            color: theme.colors.muted,
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            fontWeight: 600,
            fontFamily: theme.typography?.body?.family,
          }}
        >
          {dateLabel}
        </p>
        {/* The app name in the header is the page's title, as on every tab; this is the screen's heading under it. */}
        <h2
          style={{
            margin: `${theme.spacing.xs}px 0 0`,
            fontSize: '1.75rem',
            fontWeight: 800,
            color: theme.colors.text,
            lineHeight: 1.2,
            fontFamily: theme.typography?.heading?.family,
          }}
        >
          {t('dailyMode.heading', 'Daily Command Center')}
        </h2>
      </header>

      {/* ── Today's Focus ── */}
      <Panel title={t('dailyMode.topTasksTitle', "Today's Focus")} icon="🎯" theme={theme}>
        <EarlierOpenLine count={earlierOpen} />
        {tasks.length === 0 ? (
          <NoTasksToday earlierOpen={earlierOpen} theme={theme} />
        ) : (
          <ul
            aria-label={t('dailyMode.taskListAriaLabel', 'Top tasks for today')}
            style={{ listStyle: 'none', margin: 0, padding: 0 }}
          >
            {tasks.map((task) => (
              <TaskRow key={task.id} task={task} onComplete={handleComplete} theme={theme} />
            ))}
          </ul>
        )}
      </Panel>

      <DayPlanCard tasks={planTasks} />

      {/* ── Next Event ── */}
      <Panel title={t('dailyMode.nextEventTitle', 'Next Event')} icon="📅" theme={theme}>
        {nextEvent ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: theme.spacing.md }}>
            <span
              aria-label={t('dailyMode.eventTimeAria', 'Event time: {{time}}', {
                time: eventTimeLabel,
              })}
              style={{
                fontSize: '1.5rem',
                fontWeight: 800,
                color: theme.colors.primary,
                whiteSpace: 'nowrap',
                fontFamily: theme.typography?.heading?.family,
              }}
            >
              {eventTimeLabel}
            </span>
            <span
              style={{
                minWidth: 0,
                overflowWrap: 'anywhere',
                fontSize: '1rem',
                color: theme.colors.text,
                fontWeight: 500,
                fontFamily: theme.typography?.body?.family,
              }}
            >
              {nextEvent.title}
            </span>
          </div>
        ) : (
          <p
            style={{
              color: theme.colors.muted,
              margin: 0,
              fontSize: '0.95rem',
              fontFamily: theme.typography?.body?.family,
            }}
          >
            {t(
              'dailyMode.noEvent',
              'No more events today. You have the rest of the day free! ☀️',
            )}
          </p>
        )}
      </Panel>

      {/* ── Budget Snapshot ── */}
      <Panel title={t('dailyMode.budgetTitle', 'Budget Snapshot')} icon="💰" theme={theme}>
        {budgetNudge ? (
          <p
            style={{
              overflowWrap: 'anywhere',
              margin: 0,
              fontSize: '1rem',
              color: theme.colors.text,
              fontFamily: theme.typography?.body?.family,
            }}
          >
            <strong
              style={{
                color: theme.colors.successStrong,
                fontSize: '1.15rem',
              }}
            >
              {budgetNudge.remaining.toFixed(2)}
            </strong>{' '}
            {t('dailyMode.budgetNudgeText', 'remaining in')}{' '}
            <strong>{budgetNudge.category}</strong>
          </p>
        ) : (
          <p
            style={{
              color: theme.colors.muted,
              margin: 0,
              fontSize: '0.95rem',
              fontFamily: theme.typography?.body?.family,
            }}
          >
            {t('dailyMode.noBudget', 'No budget data available yet.')}
          </p>
        )}
      </Panel>

      {/* ── Exit CTA ── */}
      <div style={{ textAlign: 'center', marginTop: theme.spacing.xl }}>
        <button
          type="button"
          onClick={handleExit}
          aria-label={t('dailyMode.seeAllAriaLabel', 'Exit simplified view and see all tasks')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: theme.spacing.xs,
            background: 'none',
            border: `2px solid ${theme.colors.primary}`,
            borderRadius: theme.shape.radiusMd ?? 8,
            padding: `${theme.spacing.sm}px ${theme.spacing.lg}px`,
            color: theme.colors.primary,
            fontWeight: 700,
            fontSize: '0.95rem',
            cursor: 'pointer',
            fontFamily: theme.typography?.body?.family,
            transition: 'background 0.18s ease, color 0.18s ease',
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLButtonElement).style.background = theme.colors.primary;
            (e.currentTarget as HTMLButtonElement).style.color = theme.colors.primaryForeground;
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLButtonElement).style.background = 'none';
            (e.currentTarget as HTMLButtonElement).style.color = theme.colors.primary;
          }}
          onFocus={(e) => {
            (e.currentTarget as HTMLButtonElement).style.outline = `3px solid ${theme.colors.primary}`;
            (e.currentTarget as HTMLButtonElement).style.outlineOffset = '3px';
          }}
          onBlur={(e) => {
            (e.currentTarget as HTMLButtonElement).style.outline = 'none';
          }}
        >
          {t('dailyMode.seeAll', 'See all tasks')}
          <span aria-hidden="true">→</span>
        </button>
      </div>
    </section>
  );
};

export default DailyCommandCenter;
