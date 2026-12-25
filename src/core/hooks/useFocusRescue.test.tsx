import React, { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useFocusRescue } from './useFocusRescue';

afterEach(cleanup);

const List: React.FC = () => {
  const root = useFocusRescue<HTMLDivElement>();
  const [items, setItems] = useState(['one', 'two']);
  return (
    <div ref={root}>
      <section aria-label="list">
        {items.map((item) => (
          <div key={item}>
            <button type="button" onClick={() => setItems((now) => now.filter((x) => x !== item))}>
              delete {item}
            </button>
          </div>
        ))}
      </section>
      <button type="button">elsewhere</button>
    </div>
  );
};

const press = (name: string) => {
  const button = screen.getByRole('button', { name });
  button.focus();
  fireEvent.click(button);
};

describe('useFocusRescue', () => {
  it('moves focus to the nearest part still on screen, never to another button', async () => {
    render(<List />);
    press('delete one');
    const list = screen.getByRole('region', { name: 'list' });
    await waitFor(() => expect(document.activeElement).toBe(list));
    expect(list.getAttribute('tabindex')).toBe('-1');
  });

  it('stops being focusable once focus moves on', async () => {
    render(<List />);
    press('delete one');
    const list = screen.getByRole('region', { name: 'list' });
    await waitFor(() => expect(document.activeElement).toBe(list));
    act(() => screen.getByRole('button', { name: 'elsewhere' }).focus());
    expect(list.hasAttribute('tabindex')).toBe(false);
  });

  it('leaves focus alone when it had already left the removed control', async () => {
    render(<List />);
    const button = screen.getByRole('button', { name: 'delete one' });
    act(() => button.focus());
    await act(async () => button.blur());
    await act(async () => fireEvent.click(button));
    expect(document.activeElement).toBe(document.body);
  });
});
