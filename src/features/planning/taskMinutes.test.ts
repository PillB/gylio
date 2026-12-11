import { describe, expect, it } from 'vitest';
import { taskMinutes } from './taskMinutes';

describe('taskMinutes', () => {
  it('prefers the person’s own guess over the focus preset', () => {
    expect(taskMinutes({ estimateMin: 60, focusPresetMinutes: 25 }, 30)).toBe(60);
  });

  it('uses the focus preset when there is no guess', () => {
    expect(taskMinutes({ estimateMin: null, focusPresetMinutes: 45 }, 30)).toBe(45);
  });

  it('falls back to the default when neither is a positive number', () => {
    expect(taskMinutes({ estimateMin: 0, focusPresetMinutes: Number.NaN }, 30)).toBe(30);
    expect(taskMinutes({}, 25)).toBe(25);
  });
});
