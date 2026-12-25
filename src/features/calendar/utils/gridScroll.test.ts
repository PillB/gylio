import { describe, expect, it } from 'vitest';
import { initialGridScrollLeft, initialGridScrollTop } from './gridScroll';

describe('initialGridScrollTop', () => {
  it('puts "now" a third of the way down the viewport', () => {
    expect(initialGridScrollTop(600, 450, 896)).toBe(446); // 600 - 150
  });
  it('never scrolls past the end of the grid', () => {
    expect(initialGridScrollTop(880, 450, 896)).toBe(446); // clamped to content - viewport
  });
  it('stays at the top early in the morning', () => {
    expect(initialGridScrollTop(40, 450, 896)).toBe(0);
  });
  it('stays at the top when now is outside the visible hours', () => {
    expect(initialGridScrollTop(-120, 450, 896)).toBe(0);
    expect(initialGridScrollTop(2000, 450, 896)).toBe(0);
  });
});

describe('initialGridScrollLeft', () => {
  // A 320px phone: the grid is 480px wide, the time column 40px.
  const left = (day: number) => initialGridScrollLeft(day, 280, 480, 40);

  it.each([0, 1, 2, 3, 4, 5, 6])('puts the whole of day %i on screen', (day) => {
    const columnW = 440 / 7;
    const start = 40 + columnW * day - left(day);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(start + columnW).toBeLessThanOrEqual(280.5);
  });

  it('stays put when the week does not hold today, or when it all fits', () => {
    expect(left(-1)).toBe(0);
    expect(initialGridScrollLeft(6, 900, 900, 40)).toBe(0);
  });
});
