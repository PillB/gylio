import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import WinCard from './WinCard';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(cleanup);

/** A page with a button that wins something, as finishing the last task does. */
const Page = () => {
  const [win, setWin] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setWin(true)}>finish</button>
      <button type="button">behind the card</button>
      {win && <WinCard type="all_tasks_done" label="All done" onClose={() => setWin(false)} />}
    </>
  );
};

const openCard = () => {
  render(<Page />);
  const opener = screen.getByRole('button', { name: 'finish' });
  opener.focus();
  fireEvent.click(opener);
  return { opener, dialog: screen.getByRole('dialog') };
};

describe('the celebration card and the keyboard', () => {
  it('takes focus when it opens', () => {
    const { dialog } = openCard();
    expect(dialog.contains(document.activeElement), `focus is on ${document.activeElement?.textContent}`).toBe(true);
  });

  it('keeps Tab inside while it is open', () => {
    const { dialog } = openCard();
    const buttons = Array.from(dialog.querySelectorAll('button'));
    buttons[buttons.length - 1].focus();
    fireEvent.keyDown(document.activeElement as Element, { key: 'Tab' });
    expect(document.activeElement).toBe(buttons[0]);
  });

  it('gives focus back to where it came from on Escape', () => {
    const { opener } = openCard();
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
