import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { themes } from '../core/themes';
import { version as packageVersion } from '../../package.json';
import SettingsView from './SettingsView.jsx';

const state = {
  motionChoice: 'system',
  ttsEnabled: false,
  gamificationEnabled: true,
  dailyMode: false,
  adminAccess: 'not_admin',
  reports: true,
  isTinted: false,
};
const setMotionChoice = vi.fn();
const setTtsEnabled = vi.fn();
const setGamificationEnabled = vi.fn();
const setDailyMode = vi.fn();
const resetTour = vi.fn();
const speak = vi.fn();

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, options?: { topic?: string }) => (options?.topic ? `${key}(${options.topic})` : key) }),
}));
vi.mock('../core/context/ThemeContext', () => ({ useTheme: () => ({ theme: themes.light, mode: 'light', setTheme: vi.fn() }) }));
vi.mock('../core/hooks/useAccessibility', () => ({
  default: () => ({
    toggleTint: vi.fn(),
    isTinted: state.isTinted,
    speak,
    isSpeaking: false,
    motionChoice: state.motionChoice,
    setMotionChoice,
    textStylePreference: 'standard',
    setTextStylePreference: vi.fn(),
    ttsEnabled: state.ttsEnabled,
    setTtsEnabled,
  }),
}));
vi.mock('../core/hooks/useGamification', () => ({
  default: () => ({ gamificationEnabled: state.gamificationEnabled, setGamificationEnabled }),
}));
vi.mock('../features/dashboard/useDailyMode', () => ({ useDailyMode: () => ({ dailyMode: state.dailyMode, setDailyMode }) }));
vi.mock('../core/utils/backgroundSync', () => ({ legacySyncEnabled: () => false }));
vi.mock('./LegacySyncReview.jsx', () => ({ default: () => null }));
vi.mock('./SyncStatus', () => ({ SyncSettingsSection: () => null }));
vi.mock('../core/context/GuidedTourContext', () => ({ useGuidedTour: () => ({ resetTour }) }));
vi.mock('../core/context/TaskTimerContext', () => ({
  useTaskTimer: () => ({
    settings: { focusMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15, sessionsBeforeLongBreak: 4, autoStartBreak: false },
    updateSettings: vi.fn(),
  }),
}));
vi.mock('../features/ads/AdSlot', () => ({ default: () => null }));
vi.mock('../features/account/YourDataSection', () => ({ default: () => null }));
vi.mock('../features/account/SignOutSection', () => ({ default: () => null }));
vi.mock('../features/admin/useAdminAccess', () => ({ useAdminAccess: () => state.adminAccess }));
vi.mock('../core/utils/serverFeatures', () => ({ reportsEnabled: () => state.reports }));

const sentAs = (name: string) =>
  (JSON.parse(localStorage.getItem('analytics:queue') ?? '[]') as { name: string; props: unknown }[])
    .filter((event) => event.name === name)
    .map((event) => event.props);

const show = () => render(<MemoryRouter><SettingsView /></MemoryRouter>);
const section = (name: string) => screen.getByRole('region', { name });
const motionList = () => screen.getByRole('combobox', { name: 'settingsMotionLabel' }) as HTMLSelectElement;
const box = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement;

describe('SettingsView', () => {
  beforeEach(() => {
    Object.assign(state, { motionChoice: 'system', ttsEnabled: false, gamificationEnabled: true, dailyMode: false, adminAccess: 'not_admin', reports: true, isTinted: false });
    vi.clearAllMocks();
    localStorage.removeItem('analytics:queue');
  });
  afterEach(cleanup);

  it('names the help beside the tint button after the setting, the same whether the tint is on or off', () => {
    const helpName = 'shell.informationAbout(shell.screenTint)';
    show();
    expect(screen.getByRole('button', { name: 'enableTint' })).toBeTruthy();
    expect(screen.getByRole('button', { name: helpName })).toBeTruthy();
    cleanup();
    state.isTinted = true;
    show();
    expect(screen.getByRole('button', { name: 'disableTint' })).toBeTruthy();
    expect(screen.getByRole('button', { name: helpName })).toBeTruthy();
  });

  it('counts each switch that is changed, by its name and new state, and nothing before one is', () => {
    show();
    expect(sentAs('setting_changed')).toEqual([]);
    fireEvent.change(motionList(), { target: { value: 'none' } });
    fireEvent.click(box('onboarding.accessibility.tts'));
    fireEvent.click(box('settingsGamificationLabel'));
    fireEvent.click(box('dailyViewHeading'));
    expect(sentAs('setting_changed')).toEqual([
      { setting: 'motion', choice: 'none' },
      { setting: 'read_aloud', on: true },
      { setting: 'rewards', on: false },
      { setting: 'daily_view', on: true },
    ]);
  });

  it('names each on/off setting on its own checkbox and shows its saved state', () => {
    state.ttsEnabled = true;
    state.dailyMode = true;
    state.gamificationEnabled = false;
    show();
    expect(box('onboarding.accessibility.tts').checked).toBe(true);
    expect(box('settingsGamificationLabel').checked).toBe(false);
    expect(box('dailyViewHeading').checked).toBe(true);
  });

  it('saves a switch to the setting it names', () => {
    show();
    fireEvent.click(box('onboarding.accessibility.tts'));
    expect(setTtsEnabled).toHaveBeenCalledWith(true);
    fireEvent.click(box('settingsGamificationLabel'));
    expect(setGamificationEnabled).toHaveBeenCalledWith(false);
    fireEvent.click(box('dailyViewHeading'));
    expect(setDailyMode).toHaveBeenCalledWith(true);
    [setTtsEnabled, setGamificationEnabled, setDailyMode].forEach((save) => expect(save).toHaveBeenCalledTimes(1));
  });

  it('has one motion setting, a list from the device\'s own to none at all, and no separate animations switch', () => {
    state.motionChoice = 'none';
    show();
    expect([...motionList().options].map((option) => option.value)).toEqual(['system', 'standard', 'reduced', 'none']);
    expect(motionList().value).toBe('none');
    expect(screen.queryByRole('checkbox', { name: /animation/i })).toBeNull();
    fireEvent.change(motionList(), { target: { value: 'reduced' } });
    expect(setMotionChoice).toHaveBeenCalledWith('reduced');
  });

  it('does not repeat a value under the control that already shows it', () => {
    show();
    expect(document.body.textContent).not.toContain('settingsCurrentValue');
    expect(document.body.textContent).not.toContain('settingsAnimationOn');
  });

  it('keeps Daily view with the other preferences instead of in a section of its own', () => {
    show();
    expect(section('settings').contains(box('dailyViewHeading'))).toBe(true);
    expect(screen.queryByRole('region', { name: 'dailyViewHeading' })).toBeNull();
  });

  it('lists the sections in the order they are used: preferences, timer, data, help, about', () => {
    show();
    const names = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(names).toEqual(['settings', 'timerHeading', 'account.heading', 'settingsHelpHeading', 'aboutHeading']);
  });

  it('keeps the tour targets the Settings walkthrough points at', () => {
    show();
    expect(document.querySelector('[data-tour="settings-theme"]')?.contains(screen.getByRole('combobox', { name: 'settingsThemeLabel' }))).toBe(true);
    expect(document.querySelector('[data-tour="settings-gamification"]')?.contains(box('settingsGamificationLabel'))).toBe(true);
    expect(document.querySelector('[data-tour="settings-tour"]')?.contains(screen.getByRole('button', { name: /tour\.restartButton/ }))).toBe(true);
  });

  it('puts the guide, the report link and the keyboard shortcuts under Help', () => {
    show();
    const help = within(section('settingsHelpHeading'));
    fireEvent.click(help.getByRole('button', { name: /tour\.restartButton/ }));
    expect(resetTour).toHaveBeenCalledTimes(1);
    expect(help.getByRole('link', { name: 'feedback.settings.qaLink' }).getAttribute('href')).toBe('/qa');
    expect(help.queryByRole('link', { name: 'feedback.settings.planLink' })).toBeNull();
    // Hidden on touch-only devices by the `.keyboard-only` rule in index.html.
    expect(help.getByRole('heading', { level: 3, name: 'shortcutsHeading' }).closest('.keyboard-only')).not.toBeNull();
  });

  it('leaves the report link out where reports cannot be sent', () => {
    state.reports = false;
    show();
    expect(screen.queryByRole('link', { name: 'feedback.settings.qaLink' })).toBeNull();
    expect(within(section('settingsHelpHeading')).queryByRole('navigation')).toBeNull();
  });

  it('shows the version and the plan link under About, and the admin link only to an admin', () => {
    const { unmount } = show();
    const about = within(section('aboutHeading'));
    expect(section('aboutHeading').textContent).toContain(packageVersion);
    expect(about.getByRole('link', { name: 'feedback.settings.planLink' }).getAttribute('href')).toBe('/pricing');
    expect(about.queryByRole('link', { name: 'feedback.settings.adminLink' })).toBeNull();
    expect(about.queryByRole('link', { name: 'feedback.settings.qaLink' })).toBeNull();
    unmount();
    // Not while the server is still being asked, nor when it could not be asked.
    for (const adminAccess of ['checking', 'unknown']) {
      state.adminAccess = adminAccess;
      const shown = show();
      expect(within(section('aboutHeading')).getByRole('link', { name: 'feedback.settings.planLink' })).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'feedback.settings.adminLink' }), adminAccess).toBeNull();
      shown.unmount();
    }
    state.adminAccess = 'admin';
    show();
    expect(within(section('aboutHeading')).getByRole('link', { name: 'feedback.settings.adminLink' }).getAttribute('href')).toBe('/admin');
  });
});
