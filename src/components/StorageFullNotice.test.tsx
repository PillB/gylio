import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { themes } from '../core/themes';
import { openDatabase } from '../core/device/localDatabase';
import StorageFullNotice from './StorageFullNotice';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../core/context/ThemeContext', () => ({ useTheme: () => ({ theme: themes.light }) }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const write = () =>
  act(async () => {
    openDatabase('test').transaction((tx) => tx.executeSql('INSERT INTO tasks (title) VALUES (?);', ['A task']));
  });

describe('StorageFullNotice', () => {
  it('appears when a save does not fit and goes once saving works again', async () => {
    render(<StorageFullNotice />);
    expect(screen.queryByRole('alert')).toBeNull();

    const real = Storage.prototype.setItem;
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === 'gylio_sqlite') throw new DOMException('full', 'QuotaExceededError');
      real.call(this, key, value);
    });
    await write();
    expect(screen.getByRole('alert').textContent).toContain('storageFull.message');

    fireEvent.click(screen.getByRole('button', { name: 'storageFull.retry' }));
    expect(screen.getByRole('alert')).toBeTruthy();

    full.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: 'storageFull.retry' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(localStorage.getItem('gylio_sqlite')).toContain('A task');
  });
});
