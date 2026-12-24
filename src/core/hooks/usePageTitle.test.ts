import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { pageTitle, usePageTitle } from './usePageTitle';

afterEach(() => {
  cleanup();
  document.title = '';
});

describe('usePageTitle', () => {
  it('names the tab after the screen, and gives the app name back on leaving', () => {
    const { rerender, unmount } = renderHook(({ name }) => usePageTitle(name), { initialProps: { name: 'Tasks' } });
    expect(document.title).toBe('Tasks · GYLIO');
    rerender({ name: 'Budget' });
    expect(document.title).toBe('Budget · GYLIO');
    unmount();
    expect(document.title).toBe('GYLIO – Get Your Life In Order');
  });

  it('leaves a running clock in the title and remembers the screen for when it stops', () => {
    document.title = '⏱ 0:05 · Write';
    renderHook(() => usePageTitle('Budget'));
    expect(document.title).toBe('⏱ 0:05 · Write');
    expect(pageTitle('before')).toBe('Budget · GYLIO');
  });
});
