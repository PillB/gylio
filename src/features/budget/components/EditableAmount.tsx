import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { track, Events } from '../../../core/analytics';
import { useTheme } from '../../../core/context/ThemeContext';
import { escapeCancels, useFocusOnMount } from '../../../core/hooks/useReturnFocus';
import { parseMoney, positiveAmount } from '../utils/budgetValidation';
import { PrimaryButton, SecondaryButton, fieldStyle } from './BudgetControls';

type Props = {
  /** The income source or category the amount belongs to. */
  name: string;
  amount: number;
  section: 'income' | 'category';
  onSave: (amount: number) => Promise<boolean>;
};

type EditorProps = Props & { onClose: () => void };

const AmountEditor: React.FC<EditorProps> = ({ name, amount, section, onSave, onClose }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [value, setValue] = useState(String(amount));
  const [error, setError] = useState('');
  const field = useFocusOnMount<HTMLInputElement>();

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = positiveAmount(value, t);
    setError(problem);
    if (problem || !(await onSave(parseMoney(value)))) return;
    track(Events.BUDGET_ACTION, { action: 'edit_amount', section });
    onClose();
  };

  return (
    <form noValidate onSubmit={save} onKeyDown={escapeCancels(onClose)} style={{ display: 'flex', flexWrap: 'wrap', gap: theme.spacing.xs, alignItems: 'center' }}>
      <input
        ref={field}
        type="number"
        inputMode="decimal"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-label={t('budget.newAmountFor', { name })}
        style={{ ...fieldStyle(theme), width: '9rem', minHeight: 44 }}
      />
      <PrimaryButton compact onClick={() => field.current?.form?.requestSubmit()} style={{ minHeight: 44 }}>
        {t('saveLabel')}
      </PrimaryButton>
      <SecondaryButton compact onClick={onClose} style={{ minHeight: 44 }}>
        {t('cancelLabel')}
      </SecondaryButton>
      {error ? (
        <span role="alert" style={{ flexBasis: '100%', color: theme.colors.errorStrong, fontSize: '0.8rem' }}>
          {error}
        </span>
      ) : null}
    </form>
  );
};

/** An Edit button for a saved amount; editing swaps it for a field with Save and Cancel. */
const EditableAmount: React.FC<Props> = (props) => {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const wasEditing = useRef(false);
  const holder = useRef<HTMLSpanElement>(null);

  // Closing the editor puts focus back on Edit.
  useEffect(() => {
    if (!editing && wasEditing.current) holder.current?.querySelector('button')?.focus();
    wasEditing.current = editing;
  }, [editing]);

  if (editing) return <AmountEditor {...props} onClose={() => setEditing(false)} />;
  return (
    <span ref={holder}>
      <SecondaryButton compact ariaLabel={t('editNamed', { name: props.name })} onClick={() => setEditing(true)} style={{ minHeight: 44 }}>
        {t('editLabel')}
      </SecondaryButton>
    </span>
  );
};

export default EditableAmount;
