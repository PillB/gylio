import { describe, expect, it } from 'vitest';
import en from './en.json';
import es from './es-PE.json';
import { getNextStreakState } from '../core/utils/rewards';

// The copy once told people to "use" tokens and that they protect every streak. The app spends them itself,
// and never on the task streak.
describe('what the app says about skip tokens', () => {
  it('takes the two numbers from the code, in both languages', () => {
    for (const catalog of [en, es]) {
      expect(catalog.tooltips.rewards.skipTokens).toContain('{{days}}');
      expect(catalog.tooltips.rewards.skipTokens).toContain('{{weeks}}');
    }
  });

  it('matches the streak rule: a token is spent by itself on a missed day, and without one the streak restarts', () => {
    const missed = { currentKey: '2026-10-05', lastKey: '2026-10-02', currentStreak: 6, intervalDays: 1 };
    expect(getNextStreakState({ ...missed, skipTokens: 1 })).toMatchObject({ nextStreak: 6, nextSkipTokens: 0 });
    expect(getNextStreakState({ ...missed, skipTokens: 0 })).toMatchObject({ nextStreak: 1 });
  });
});
