import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Events, track } from '../../core/analytics';
import { useToast } from '../../core/context/ToastContext';
import useAccessibility from '../../core/hooks/useAccessibility';
import useDB from '../../core/hooks/useDB';
import { dueReminders, type DueReminder, type ReminderSource } from './dueReminders';
import { canNotify, showSystemNotification } from './notify';
import { rememberShown, shownKeys } from './shownReminders';

export const CHECK_EVERY_MS = 20_000;
/** A reminder stays until it is closed: someone who looked away must still find it. */
const UNTIL_CLOSED = Number.POSITIVE_INFINITY;

const whenText = (startsAt: number, now: number, language: string): string => {
  const start = new Date(startsAt);
  const time: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
  const sameDay = start.toDateString() === new Date(now).toDateString();
  return start.toLocaleString(language, sameDay ? time : { weekday: 'short', day: 'numeric', month: 'short', ...time });
};

/**
 * Shows calendar and social plan reminders while the app is open. It draws nothing itself. A closed app cannot
 * remind anyone, which the reminder fields say.
 */
const ReminderWatcher = (): null => {
  const { t, i18n } = useTranslation();
  const { ttsEnabled } = useAccessibility();
  const { ready, getEvents, getSocialPlans } = useDB();
  const { info } = useToast();

  // The newest of everything the check reads, so the timer is set up once rather than on every render.
  const latest = useRef({ t, language: i18n.language, ttsEnabled, getEvents, getSocialPlans, info });
  latest.current = { t, language: i18n.language, ttsEnabled, getEvents, getSocialPlans, info };

  useEffect(() => {
    if (!ready) return undefined;
    let busy = false;

    const sources = async (): Promise<ReminderSource[]> => {
      const [events, plans] = await Promise.all([latest.current.getEvents(), latest.current.getSocialPlans()]);
      return [
        ...events.map((e) => ({ kind: 'event' as const, id: e.id, title: e.title, start: e.startDate, minutesBefore: e.reminderMinutesBefore })),
        ...plans.map((p) => ({ kind: 'social' as const, id: p.id, title: p.title, start: p.dateTime, minutesBefore: p.reminderMinutesBefore })),
      ];
    };

    const show = async (reminder: DueReminder, now: number) => {
      const { t: translate, language, ttsEnabled: sound, info: toast } = latest.current;
      // Recorded first: a second look must not show it again while this one is still on its way.
      rememberShown(reminder.key, reminder.startsAt, now);
      const heading = translate(reminder.kind === 'social' ? 'social.reminderTitle' : 'reminders.eventTitle');
      const body = translate('reminders.body', { title: reminder.title, time: whenText(reminder.startsAt, now, language) });
      toast(`${heading}: ${body}`, UNTIL_CLOSED);
      const system = await showSystemNotification(heading, { body, tag: reminder.key, silent: reminder.kind === 'social' && !sound });
      track(Events.REMINDER_SHOWN, { kind: reminder.kind, system });
    };

    const check = async () => {
      // A hidden tab that cannot notify would spend the reminder where nobody sees it: leave it for a visible one.
      if (busy || (document.visibilityState === 'hidden' && !canNotify())) return;
      busy = true;
      try {
        const all = await sources();
        const now = Date.now();
        for (const reminder of dueReminders(all, now, shownKeys())) await show(reminder, now);
      } catch (error) {
        console.warn('Could not check reminders', error instanceof Error ? error.message : error);
      } finally {
        busy = false;
      }
    };

    void check();
    const timer = window.setInterval(() => void check(), CHECK_EVERY_MS);
    // A hidden tab's timers are slowed down: look again as soon as the person is back.
    const onShow = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onShow);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [ready]);

  return null;
};

export default ReminderWatcher;
