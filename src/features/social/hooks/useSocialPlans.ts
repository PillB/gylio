import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useDB, { type SocialPlan, type SocialStep } from '../../../core/hooks/useDB';
import useAccessibility from '../../../core/hooks/useAccessibility';
import { useReminderPermission } from '../../reminders/useReminderPermission';
import { useOnDataChanged } from '../../../core/hooks/useOnDataChanged';


type UseSocialPlansResult = {
  plans: SocialPlan[];
  loading: boolean;
  refreshPlans: () => Promise<void>;
  addPlan: (payload: {
    title: string;
    type: SocialPlan['type'];
    dateTime?: string | null;
    steps?: SocialStep[];
    reminderMinutesBefore?: number | null;
    energyLevel?: SocialPlan['energyLevel'];
    notes?: string | null;
    relationshipType?: string | null;
    person?: string | null;
  }) => Promise<SocialPlan | null>;
  updatePlan: (id: number, updates: Partial<Omit<SocialPlan, 'id'>>) => Promise<SocialPlan | null>;
  removePlan: (id: number) => Promise<boolean>;
  toggleStep: (id: number, stepIndex: number) => Promise<void>;
  readPlan: (plan: SocialPlan) => Promise<void>;
};

const parseDateTime = (value: string | null | undefined) => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const useSocialPlans = (): UseSocialPlansResult => {
  const { t, i18n } = useTranslation();
  const { speak } = useAccessibility();
  const { ready, getSocialPlans, getSocialPlanById, insertSocialPlan, updateSocialPlan, deleteSocialPlan } = useDB();
  const [loading, setLoading] = useState(true);
  const [plans, setPlans] = useState<SocialPlan[]>([]);
  const askForReminder = useReminderPermission();

  const refreshPlans = useCallback(async () => {
    if (!ready) return;

    setLoading(true);
    try {
      const fetched = await getSocialPlans();
      setPlans(fetched);
    } catch (error) {
      console.error('Failed to load social plans', error);
    } finally {
      setLoading(false);
    }
  }, [getSocialPlans, ready]);

  useEffect(() => {
    refreshPlans();
  }, [refreshPlans]);

  // Another tab saved (or the account sent a change): show it, without the loading state.
  useOnDataChanged(() => {
    if (!ready) return;
    getSocialPlans().then(setPlans).catch((error) => console.error('Failed to refresh social plans', error));
  });

  const addPlan = useCallback(
    async ({
      title,
      type,
      dateTime = null,
      steps = [],
      reminderMinutesBefore = null,
      energyLevel = 'LOW',
      notes = null,
      relationshipType = null,
      person = null
    }: {
      title: string;
      type: SocialPlan['type'];
      dateTime?: string | null;
      steps?: SocialStep[];
      reminderMinutesBefore?: number | null;
      energyLevel?: SocialPlan['energyLevel'];
      notes?: string | null;
      relationshipType?: string | null;
      person?: string | null;
    }) => {
      const trimmed = title.trim();
      if (!trimmed) return null;
      askForReminder(reminderMinutesBefore, dateTime);

      try {
        const created = await insertSocialPlan(
          trimmed,
          type,
          dateTime,
          steps,
          reminderMinutesBefore,
          energyLevel,
          notes,
          relationshipType,
          person
        );
        setPlans((prev) => [created, ...prev]);
        await refreshPlans();
        return created;
      } catch (error) {
        console.error('Failed to create social plan', error);
        return null;
      }
    },
    [askForReminder, insertSocialPlan, refreshPlans]
  );

  const updatePlan = useCallback(
    async (id: number, updates: Partial<Omit<SocialPlan, 'id'>>) => {
      askForReminder(updates.reminderMinutesBefore);
      try {
        const updated = await updateSocialPlan(id, updates);
        if (!updated) return null;
        setPlans((prev) => prev.map((entry) => (entry.id === id ? updated : entry)));
        await refreshPlans();
        return updated;
      } catch (error) {
        console.error('Failed to update social plan', error);
        return null;
      }
    },
    [askForReminder, refreshPlans, updateSocialPlan]
  );

  const removePlan = useCallback(
    async (id: number) => {
      try {
        const removed = await deleteSocialPlan(id);
        if (removed) {
          setPlans((prev) => prev.filter((plan) => plan.id !== id));
        }
        return removed;
      } catch (error) {
        console.error('Failed to delete social plan', error);
        return false;
      }
    },
    [deleteSocialPlan]
  );

  const toggleStep = useCallback(
    async (id: number, stepIndex: number) => {
      // From the saved plan, not this screen's copy: another tab may have ticked a step since it was drawn.
      const target = await getSocialPlanById(id).catch(() => null);
      if (!target) return;
      const currentStep = target.steps[stepIndex];
      if (!currentStep) return;

      const updatedSteps = target.steps.map((step, index) =>
        index === stepIndex ? { ...step, done: !step.done } : step
      );

      try {
        const updated = await updateSocialPlan(id, { steps: updatedSteps });
        if (!updated) return;
        setPlans((prev) => prev.map((entry) => (entry.id === id ? updated : entry)));
        await refreshPlans();
      } catch (error) {
        console.error('Failed to update social step', error);
      }
    },
    [getSocialPlanById, refreshPlans, updateSocialPlan]
  );

  const readPlan = useCallback(
    async (plan: SocialPlan) => {
      const date = parseDateTime(plan.dateTime);
      const dateLabel = date
        ? new Intl.DateTimeFormat(i18n.language, {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit'
          }).format(date)
        : t('social.dateTimeOptional');
      const typeLabel = t(`social.type.${plan.type.toLowerCase()}`);
      const energyLabel = t(`social.energy.${plan.energyLevel.toLowerCase()}`);
      const summary = t('social.readSummary', {
        title: plan.title,
        type: typeLabel,
        energy: energyLabel,
        dateTime: dateLabel
      });
      await speak(summary);
    },
    [i18n.language, speak, t]
  );

  const sortedPlans = useMemo(
    () => [...plans].sort((a, b) => (a.createdAt && b.createdAt ? b.createdAt.localeCompare(a.createdAt) : b.id - a.id)),
    [plans]
  );

  return {
    plans: sortedPlans,
    loading,
    refreshPlans,
    addPlan,
    updatePlan,
    removePlan,
    toggleStep,
    readPlan
  };
};

export default useSocialPlans;
