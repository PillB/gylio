/**
 * Lightweight analytics event layer.
 *
 * Queues events to localStorage so they survive page reloads and can be
 * flushed to a real provider (PostHog, Amplitude, Mixpanel) later by
 * swapping the `flush` implementation below.
 *
 * Usage:
 *   import { track } from '../core/analytics';
 *   track('task_completed', { taskId: 42, withSubtasks: true });
 */

export type AnalyticsEvent = {
  /** Unique per event, so a re-sent upload is stored once on the server. */
  id?: string;
  /** Whether someone was signed in when it happened (the upload may run before sign-in loads). */
  signedIn?: boolean;
  name: string;
  props?: Record<string, unknown>;
  ts: number; // epoch ms
  sessionId: string;
};

const SESSION_KEY = 'analytics:sessionId';
const QUEUE_KEY   = 'analytics:queue';
const MAX_QUEUE   = 200;

// ── Session ID (persists for the tab lifetime) ─────────────────────────────

function getSessionId(): string {
  try {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return 'unknown';
  }
}

// ── Queue helpers ──────────────────────────────────────────────────────────

function readQueue(): AnalyticsEvent[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    // A damaged queue must cost the events, not the app: every screen records one as it opens.
    return Array.isArray(parsed) ? (parsed.filter((event) => event && typeof event === 'object') as AnalyticsEvent[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(events: AnalyticsEvent[]): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(events.slice(-MAX_QUEUE)));
  } catch {
    // Storage full — drop silently.
  }
}

// ── Core track function ────────────────────────────────────────────────────

function newEventId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

function isSignedIn(): boolean {
  try {
    return Boolean((window as unknown as { Clerk?: { user?: unknown } }).Clerk?.user);
  } catch {
    return false;
  }
}

export function track(name: string, props?: Record<string, unknown>): void {
  const event: AnalyticsEvent = {
    id: newEventId(),
    signedIn: isSignedIn(),
    name,
    props,
    ts: Date.now(),
    sessionId: getSessionId(),
  };

  // In development, log to console for observability.
  if (import.meta.env.DEV) {
    console.debug('[analytics]', name, props ?? '');
  }

  const queue = readQueue();
  queue.push(event);
  writeQueue(queue);

  // Delivery: upload.ts drains this queue to the Gylio API (POST
  // /api/analytics/events) every 60s and on page hide when the build has a
  // backend (VITE_BILLING_ENABLED=true). Static previews keep events local.
}

// ── Flush (call periodically or on page hide) ─────────────────────────────

export function flushQueue(): AnalyticsEvent[] {
  const queue = readQueue();
  writeQueue([]);
  return queue;
}

// ── Pre-defined event names (prevents typos) ──────────────────────────────

export const Events = {
  // Lifecycle
  APP_OPEN:                        'app_open',
  ONBOARDING_STEP:                 'onboarding_step',
  ONBOARDING_COMPLETE:             'onboarding_complete',

  // Tasks
  TASK_CREATED:                    'task_created',
  TASK_COMPLETED:                  'task_completed',
  TASK_UNCOMPLETED:                'task_uncompleted',
  ALL_TODAY_TASKS_DONE:            'all_today_tasks_done',
  TEMPLATE_SELECTED:               'template_selected',
  FOCUS_SESSION_STARTED:           'focus_session_started',
  FOCUS_SESSION_COMPLETED:         'focus_session_completed',
  REMINDER_SHOWN:                  'reminder_shown',

  // Routines
  ROUTINE_CREATED:                 'routine_created',
  ROUTINE_COMPLETED:               'routine_completed',
  ROUTINE_TEMPLATE_USED:           'routine_template_used',
  // The free routine limit and its thank-you: step reached | see_pro | extra_given | extra_seen.
  ROUTINE_LIMIT:                   'routine_limit',
  ROUTINE_DELETED:                 'routine_deleted',
  // First time this device reaches 1, 3, 7, 14, 28 or 56 different days with a routine done (routineAllowance.ts).
  ROUTINE_DAYS:                    'routine_days',

  // Budget
  BUDGET_ACTION:                   'budget_action',
  DIAGNOSTIC_RUN:                  'diagnostic_run',
  DIAGNOSTIC_APPLIED:              'diagnostic_applied',

  // Social
  SOCIAL_PLAN_CREATED:             'social_plan_created',
  // Connection Lab: event props contain only lesson IDs and practice counts, never personal text.
  CONNECTION_LAB_VIEWED:           'connection_lab_viewed',
  CONNECTION_LAB_STARTED:          'connection_lab_started',
  CONNECTION_LAB_CHOICE:           'connection_lab_choice',
  CONNECTION_LAB_SKIPPED:          'connection_lab_skipped',
  CONNECTION_LAB_FINISHED:         'connection_lab_finished',

  // Gamification
  STREAK_MILESTONE:                'streak_milestone',
  WIN_CARD_SHOWN:                  'win_card_shown',
  WIN_CARD_SHARED:                 'win_card_shared',
  LEVEL_UP:                        'level_up',

  // Retention
  WELCOME_BACK_SHOWN:              'welcome_back_shown',
  WELCOME_BACK_FRESH_START:        'welcome_back_fresh_start',
  DAY2_PROMPT_SHOWN:               'day2_prompt_shown',

  // Recurring reliability
  RECURRING_EXPECTED_MISSING:      'recurring_expected_missing',
  RECURRING_REPAIRED:              'recurring_repaired',
  RECURRING_RELIABILITY_VIEWED:    'recurring_reliability_viewed',
  RECURRING_MANUAL_CHECK_TRIGGERED:'recurring_manual_check_triggered',

  // Upgrade / subscription
  UPGRADE_PROMPT_VIEWED:           'upgrade_prompt_viewed',
  UPGRADE_CLICKED:                 'upgrade_clicked',
  TRY_ONCE_USED:                   'try_once_used',

  // Streak recovery
  STREAK_RECOVERY_STARTED:         'streak_recovery_started',
  STREAK_RECOVERY_COMPLETED:       'streak_recovery_completed',

  // Budget data freshness
  BUDGET_DATA_STALE_WARNING_SHOWN: 'budget_data_stale_warning_shown',
  BUDGET_RECONCILIATION_CONFIRMED: 'budget_reconciliation_confirmed',

  // Budget deletes and their Undo: { kind: 'income' | 'category' | 'transaction' | 'debt', step: 'removed' | 'undone' | 'undo_failed' }
  BUDGET_REMOVAL:                  'budget_removal',

  // Signing out: { step, removeData }, and a removal finished as the next page started
  SIGN_OUT:                        'sign_out',
  // Deleting the account: { step: 'asked' | 'cancelled' | 'started' | 'failed' | 'sign_in_left' | 'deleted' }
  ACCOUNT_DELETE:                  'account_delete',
  DEVICE_DATA_REMOVED:             'device_data_removed',

  // A link that matches no screen, a screen that failed, or one that needs the newer build: { kind }
  ROUTE_PROBLEM:                   'route_problem',

  // Which state of a screen was shown: { screen: 'tasks' | 'calendar' | 'routines', state: 'empty' | 'has_items' },
  // { screen: 'budget_transactions', state: 'needs_category' | 'form' }. Sent once per state (useScreenState).
  SCREEN_STATE:                    'screen_state',

  // The language selector: { to: 'en' | 'es-PE' }. "Failed" is a language whose text could not be fetched
  // (no connection and not cached yet); the app stays in the language it was in.
  LANGUAGE_CHANGED:                'language_changed',
  LANGUAGE_LOAD_FAILED:            'language_load_failed',

  // The sign-in or sign-up form could not load (offline, or the account service blocked): { form: 'sign_in' | 'sign_up' }.
  // "Retried" is the Try again button on that message.
  ACCOUNT_FORM_FAILED:             'account_form_failed',
  ACCOUNT_FORM_RETRIED:            'account_form_retried',

  // A bug report, idea or question sent from the feedback form: { kind }. "Failed" is one the server did not take:
  // { kind, status } with the HTTP status, or 0 when there was no answer (offline).
  FEEDBACK_SUBMITTED:              'feedback_submitted',
  FEEDBACK_FAILED:                 'feedback_failed',

  // A setting changed in Settings: { setting: 'read_aloud' | 'rewards' | 'daily_view', on } for a switch,
  // { setting: 'motion', choice: 'system' | 'standard' | 'reduced' | 'none' } for the motion list.
  SETTING_CHANGED:                 'setting_changed',

  // Daily command center
  DAILY_MODE_ENABLED:              'daily_mode_enabled',
  DAILY_MODE_TASK_COMPLETED:       'daily_mode_task_completed',
  DAILY_MODE_EXITED:               'daily_mode_exited',
} as const;
