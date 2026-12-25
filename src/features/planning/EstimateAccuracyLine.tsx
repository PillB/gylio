import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../core/context/ThemeContext';
import useDB from '../../core/hooks/useDB';
import { secondsToMinutes, workedSeconds } from '../timetracking/trackedTime';
import { MIN_SCORED_TASKS, actualMinutesByTask, readSuggestionLog, scoreSuggestions, type SuggestionScore } from './suggestionLog';

/**
 * Settings line: how the time suggestions did on this person's own finished tasks. Computed on the device from the
 * device-only log; nothing is stored or sent. Hidden until there are enough finished tasks for the numbers to mean something.
 */
const EstimateAccuracyLine: React.FC = () => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { ready, getTasks } = useDB();
  const [score, setScore] = useState<SuggestionScore | null>(null);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    getTasks()
      .then((tasks) => {
        const actual = actualMinutesByTask(tasks, (log) => secondsToMinutes(workedSeconds(log)));
        if (!cancelled) setScore(scoreSuggestions(readSuggestionLog(), actual));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [ready, getTasks]);

  if (!score || score.n < MIN_SCORED_TASKS) return null;
  const count = (share: number) => Math.round(share * score.n);
  return (
    <p role="status" style={{ margin: 0, color: theme.colors.muted }}>
      {t('estimate.accuracy', { total: score.n, suggested: count(score.withinSuggested), typed: count(score.withinTyped) })}
    </p>
  );
};

export default EstimateAccuracyLine;
