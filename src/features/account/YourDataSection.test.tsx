import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { themes } from '../../core/themes';
import YourDataSection from './YourDataSection';
import { buildDataFile, countEntries } from './dataFile';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }));
vi.mock('../../core/context/ThemeContext', () => ({ useTheme: () => ({ theme: themes.light }) }));
vi.mock('../../core/context/AuthContext', () => ({ useAppAuth: () => ({ userId: 'user_1' }) }));
vi.mock('./AccountSyncContext', () => ({ useAccountSync: () => ({ saveNow: async () => undefined, status: 'idle' }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  localStorage.clear();
});

const chooseFile = async () => {
  const file = new File([buildDataFile({ gylio_sqlite: '{}' }, '2026-12-01T00:00:00.000Z')], 'gylio.json', { type: 'application/json' });
  // jsdom's File has no text() everywhere.
  Object.defineProperty(file, 'text', { value: async () => buildDataFile({ gylio_sqlite: '{}' }, '2026-12-01T00:00:00.000Z') });
  await act(async () => {
    fireEvent.change(screen.getByLabelText('account.restore.label'), { target: { files: [file] } });
  });
};

describe('restoring from a file', () => {
  it('says the account and other devices follow when this device syncs', async () => {
    vi.stubEnv('VITE_SYNC_ENABLED', 'true');
    render(<YourDataSection />);
    await chooseFile();
    expect(screen.getByText('account.restore.synced')).toBeTruthy();
  });

  it('moves focus to Cancel and describes the question with the sync warning', async () => {
    vi.stubEnv('VITE_SYNC_ENABLED', 'true');
    render(<YourDataSection />);
    await chooseFile();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'account.restore.cancel' }));
    const described = screen.getByRole('alertdialog').getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(described)?.textContent).toBe('account.restore.synced');
  });

  it('does not mention other devices when it does not sync', async () => {
    vi.stubEnv('VITE_SYNC_ENABLED', '');
    render(<YourDataSection />);
    await chooseFile();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.queryByText('account.restore.synced')).toBeNull();
  });
});

describe('the number shown for a file', () => {
  it('counts what is inside, not the storage keys', () => {
    const rows = (n: number) => ({ rows: Array.from({ length: n }, (_, id) => ({ id })) });
    const data = { gylio_sqlite: JSON.stringify({ tasks: rows(3), events: rows(2), rewards_progress: rows(1) }), gylio_lang: 'en', 'gylio:dailyMode': 'true' };
    expect(countEntries(data)).toBe(5);
    expect(countEntries({ gylio_sqlite: 'damaged' })).toBe(0);
  });
});
