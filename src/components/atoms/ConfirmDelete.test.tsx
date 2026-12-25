import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ConfirmDelete from './ConfirmDelete';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../core/context/ThemeContext', () => ({ useTheme: () => ({ theme: { colors: { text: '#000' } } }) }));
afterEach(cleanup);

const show = (onDelete = vi.fn(async () => true)) => {
  render(<ConfirmDelete label="Delete lunch" question="Delete lunch?" onDelete={onDelete} styles={{ delete: {}, yes: {}, cancel: {} }} />);
  return onDelete;
};
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('ConfirmDelete', () => {
  it('deletes only after a Yes', () => {
    const onDelete = show();
    press('Delete lunch');
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByText('Delete lunch?')).toBeTruthy();
    press('yesLabel');
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('starts on Cancel, so a second Enter keeps the item, and returns to Delete', () => {
    const onDelete = show();
    press('Delete lunch');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'cancelLabel' }));
    press('cancelLabel');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete lunch' }));
    expect(onDelete).not.toHaveBeenCalled();
  });
});
