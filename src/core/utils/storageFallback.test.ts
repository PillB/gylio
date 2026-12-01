import { describe, expect, it } from 'vitest';
import { MemoryStorage, ensureStorage } from './storageFallback';

/** A window as a sandboxed frame has it: reading either storage throws, as Chromium does without allow-same-origin. */
const sandboxedWindow = (): Window => {
  const win = {} as Record<string, unknown>;
  for (const name of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(win, name, {
      configurable: true,
      get() { throw new DOMException(`Failed to read the '${name}' property: the document is sandboxed`, 'SecurityError'); },
    });
  }
  return win as unknown as Window;
};

describe('ensureStorage', () => {
  it('replaces storage that refuses reads with one that works for the life of the page', () => {
    const win = sandboxedWindow();
    expect(ensureStorage(win)).toEqual(['localStorage', 'sessionStorage']);
    win.localStorage.setItem('a', '1');
    expect([win.localStorage.getItem('a'), win.localStorage.getItem('missing'), win.sessionStorage.getItem('a')]).toEqual(['1', null, null]);
  });

  it('leaves working storage alone', () => {
    const working = new MemoryStorage();
    const win = { localStorage: working, sessionStorage: new MemoryStorage() } as unknown as Window;
    expect(ensureStorage(win)).toEqual([]);
    expect(win.localStorage).toBe(working);
  });

  it('keeps Storage semantics: values are strings, keys count, remove and clear work', () => {
    const store = new MemoryStorage();
    store.setItem('n', 5 as unknown as string);
    store.setItem('m', 'x');
    expect([store.getItem('n'), store.length, store.key(1)]).toEqual(['5', 2, 'm']);
    store.removeItem('n');
    store.clear();
    expect(store.length).toBe(0);
  });
});
