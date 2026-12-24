import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../core/context/ToastContext';
import { askToNotify } from './notify';

/**
 * Asks for notification permission when something with a reminder is saved, and says so when notifications are
 * off, so nobody waits for one that cannot come. Call it before the first `await` of the save.
 */
export const useReminderPermission = () => {
  const { t } = useTranslation();
  const { info } = useToast();
  return useCallback(
    /** `start` is what the reminder counts back from; without one there is nothing to ask for. */
    (minutesBefore: number | null | undefined, start: string | null = 'set'): void => {
      if (!start || minutesBefore === null || minutesBefore === undefined) return;
      void askToNotify().then((allowed) => {
        if (!allowed) info(t('reminders.blocked'), 8000);
      });
    },
    [info, t],
  );
};
