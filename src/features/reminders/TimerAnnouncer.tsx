import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Events, track } from '../../core/analytics';
import { useTaskTimer } from '../../core/context/TaskTimerContext';
import type { ActiveTimerState } from '../../core/context/timerMachine';
import { useToast } from '../../core/context/ToastContext';
import { showSystemNotification } from './notify';

export type PhaseEnd = 'focus' | 'break';

const TOAST_MS = 60_000;

/**
 * Which phase ran out between two looks at the timer. A skipped or stopped phase is the person's own press, and
 * they are looking at the screen when they make it, so it is not announced.
 */
export const phaseThatEnded = (before: ActiveTimerState | null, after: ActiveTimerState | null, now: number): PhaseEnd | null => {
  if (!before || !after || before.runStartedAt !== after.runStartedAt) return null;
  if (after.focusSessionsCompleted > before.focusSessionsCompleted) return 'focus';
  const breakRanOut = before.phase !== 'focus' && after.phase === 'focus' && before.endsAt !== null && now >= before.endsAt;
  return breakRanOut ? 'break' : null;
};

/**
 * Says when a focus block or a break has run out. The timer used to move on without a word, so someone working
 * in another tab never knew. A system notification appears only if notifications are already allowed.
 */
const TimerAnnouncer = (): null => {
  const { t } = useTranslation();
  const { activeTimer } = useTaskTimer();
  const { info } = useToast();
  const last = useRef(activeTimer);

  useEffect(() => {
    const ended = phaseThatEnded(last.current, activeTimer, Date.now());
    last.current = activeTimer;
    if (!ended) return;
    const message = t(ended === 'focus' ? 'reminders.focusDone' : 'reminders.breakDone');
    info(message, TOAST_MS);
    void showSystemNotification(message, { tag: 'gylio-focus-timer' }).then((system) =>
      track(Events.REMINDER_SHOWN, { kind: `${ended}_end`, system }),
    );
  }, [activeTimer, info, t]);

  return null;
};

export default TimerAnnouncer;
