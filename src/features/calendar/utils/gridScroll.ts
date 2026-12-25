/**
 * Where to scroll a time grid so the current time sits about a third of the way
 * down the viewport: the user sees what is coming up and a little of what just
 * passed, instead of a grid that always opens at the earliest hour.
 *
 * @param nowOffset  pixels from the top of the grid body to "now" (negative or past the end when outside the grid)
 * @param viewportH  visible height of the scroll container
 * @param contentH   full height of the grid body
 */
export function initialGridScrollTop(nowOffset: number, viewportH: number, contentH: number): number {
  if (nowOffset <= 0 || nowOffset >= contentH) return 0;
  const maxScroll = Math.max(0, contentH - viewportH);
  return Math.min(maxScroll, Math.max(0, Math.round(nowOffset - viewportH / 3)));
}

/**
 * On a phone only about half the week fits, and it opened on Monday: from Thursday on, today was off screen.
 * Scrolls sideways so today's column sits in the middle, as far as the edges allow.
 *
 * @param dayIndex  today's column (0-6), or -1 when the week shown does not hold today
 */
export function initialGridScrollLeft(dayIndex: number, viewportW: number, contentW: number, timeColW: number): number {
  if (dayIndex < 0 || contentW <= viewportW) return 0;
  const columnW = (contentW - timeColW) / 7;
  const middle = timeColW + columnW * (dayIndex + 0.5);
  return Math.min(contentW - viewportW, Math.max(0, Math.round(middle - viewportW / 2)));
}
