import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../core/context/ThemeContext';
import { calibrateEstimate, type EstimateSample } from '../../planning/calibrateEstimate';
import type { SuggestionInfo } from '../../planning/suggestionLog';
import { controlStyle, textInputStyle } from '../../tasks/components/taskStyles';
import { ESTIMATE_PRESETS, formatMinutes, parseMinutes } from '../trackedTime';

type Props = {
  value: number | null;
  onChange: (minutes: number | null) => void;
  /** Finished tasks that had an estimate and timed work; drives the personal suggestion. */
  samples?: EstimateSample[];
  idPrefix: string;
  /** Told what was suggested for the current estimate and whether it was taken; null when nothing is suggested. */
  onSuggestion?: (info: SuggestionInfo | null) => void;
  /** The draft's last report, so a picker that is closed and reopened (and so mounted afresh) remembers a taken suggestion. */
  initialSuggestion?: SuggestionInfo | null;
};

/** A suggestion, never an automatic change: only appears when the buffered time is longer than the guess. */
const BufferHint: React.FC<{ suggestedMin: number; basis: 'history' | 'default-buffer'; ratio: number; onUse: () => void }> = ({ suggestedMin, basis, ratio, onUse }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const text =
    basis === 'history'
      ? t('estimate.hintHistory', { ratio: ratio.toFixed(1), suggested: formatMinutes(suggestedMin) })
      : t('estimate.hintDefault', { suggested: formatMinutes(suggestedMin) });
  return (
    <div style={{ display: 'flex', gap: theme.spacing.xs, alignItems: 'center', flexWrap: 'wrap', color: theme.colors.muted, fontSize: '0.85rem' }}>
      <span>{text}</span>
      <button type="button" style={controlStyle(theme)} onClick={onUse}>
        {t('estimate.useSuggestion', { suggested: formatMinutes(suggestedMin) })}
      </button>
    </div>
  );
};

/**
 * Works out the suggestion for the current estimate and reports it. While the estimate still equals a taken suggestion
 * the hint stays hidden and the typed value is the basis: before this, taking it made the hint offer another 25% on top
 * of the new number, and so on.
 */
const useEstimateSuggestion = (
  value: number | null,
  samples: EstimateSample[],
  onChange: (minutes: number | null) => void,
  onSuggestion?: (info: SuggestionInfo | null) => void,
  initialSuggestion?: SuggestionInfo | null,
) => {
  const [taken, setTaken] = useState<{ typedMin: number; suggestedMin: number } | null>(() =>
    initialSuggestion?.accepted ? { typedMin: initialSuggestion.typedMin, suggestedMin: initialSuggestion.suggestedMin } : null,
  );
  const active = taken && value === taken.suggestedMin ? taken : null;
  const basisMin = active ? active.typedMin : value;
  const result = basisMin ? calibrateEstimate(basisMin, samples) : null;
  const suggestion: SuggestionInfo | null =
    result && basisMin && result.suggestedMin > basisMin
      ? { typedMin: basisMin, suggestedMin: result.suggestedMin, ratio: result.ratio, basis: result.basis, accepted: Boolean(active) }
      : null;
  const reportKey = suggestion ? `${suggestion.typedMin}:${suggestion.suggestedMin}:${suggestion.accepted}` : '';
  useEffect(() => {
    onSuggestion?.(suggestion);
    // reportKey captures every field of `suggestion`; the callback is a state setter and is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportKey]);
  const take = () => {
    if (!suggestion) return;
    setTaken({ typedMin: suggestion.typedMin, suggestedMin: suggestion.suggestedMin });
    onChange(suggestion.suggestedMin);
  };
  return { suggestion, active, take };
};

/** Optional "how long do you think this will take?" with one-tap chips and a free box for anything else. */
const EstimatePicker: React.FC<Props> = ({ value, onChange, samples = [], idPrefix, onSuggestion, initialSuggestion }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [custom, setCustom] = useState('');
  const customMinutes = parseMinutes(custom);
  const { suggestion, active, take } = useEstimateSuggestion(value, samples, onChange, onSuggestion, initialSuggestion);
  const chip = (selected: boolean): React.CSSProperties =>
    controlStyle(theme, {
      borderRadius: theme.shape.radiusFull,
      border: `2px solid ${selected ? theme.colors.primary : theme.colors.border}`,
      fontWeight: selected ? 700 : 400,
      cursor: 'pointer',
    });
  return (
    <div role="group" aria-labelledby={`${idPrefix}-label`} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: theme.spacing.xs, minWidth: 0 }}>
      <span id={`${idPrefix}-label`} style={{ fontWeight: 600, fontSize: '0.875rem' }}>
        {t('estimate.label')}
      </span>
      <div style={{ display: 'flex', gap: theme.spacing.xs, flexWrap: 'wrap', alignItems: 'center' }}>
        {ESTIMATE_PRESETS.map((minutes) => (
          <button key={minutes} type="button" aria-pressed={value === minutes} style={chip(value === minutes)} onClick={() => onChange(value === minutes ? null : minutes)}>
            {formatMinutes(minutes)}
          </button>
        ))}
        <label htmlFor={`${idPrefix}-custom`} style={{ position: 'absolute', left: -9999 }}>
          {t('estimate.customLabel')}
        </label>
        <input
          id={`${idPrefix}-custom`}
          value={custom}
          placeholder={t('estimate.customPlaceholder')}
          aria-invalid={custom.trim() !== '' && customMinutes === null}
          onChange={(event) => {
            setCustom(event.target.value);
            const minutes = parseMinutes(event.target.value);
            if (minutes !== null) onChange(minutes);
          }}
          style={textInputStyle(theme, { flex: '1 1 150px', minWidth: 150 })}
        />
      </div>
      <span style={{ color: theme.colors.muted, fontSize: '0.8rem' }}>{value ? t('estimate.chosen', { duration: formatMinutes(value) }) : t('estimate.optional')}</span>
      {suggestion && !active ? <BufferHint suggestedMin={suggestion.suggestedMin} basis={suggestion.basis} ratio={suggestion.ratio} onUse={take} /> : null}
    </div>
  );
};

export default EstimatePicker;
