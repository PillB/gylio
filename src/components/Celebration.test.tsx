import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Celebration from './Celebration';

const success = vi.fn();
vi.mock('../core/context/ToastContext', () => ({ useToast: () => ({ success }) }));
vi.mock('./WinCard', () => ({ default: ({ label }: { label: string }) => <div role="dialog">{label}</div> }));

const onClose = vi.fn();
const celebrate = () => render(<Celebration type="routine_complete" label="Morning" quiet="Done for today." onClose={onClose} />);

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(cleanup);

describe('Celebration', () => {
  it('shows the card while Gamification is on', async () => {
    celebrate();
    expect((await screen.findByRole('dialog')).textContent).toBe('Morning');
    expect(success).not.toHaveBeenCalled();
  });

  it('says it quietly and never takes over the screen when Gamification is off', async () => {
    localStorage.setItem('settings:gamification', 'false');
    celebrate();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(success).toHaveBeenCalledWith('Done for today.');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
