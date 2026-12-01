/**
 * A sandboxed frame without `allow-same-origin` (how an artifact is hosted) answers every read of `localStorage` and
 * `sessionStorage` with a SecurityError, and a lot of the app reads them while drawing. Where that happens this puts
 * an in-memory Storage in their place: the app works for as long as the page is open and nothing is kept after it.
 * Where the real one works, it is left alone.
 */
export class MemoryStorage implements Storage {
  private items = new Map<string, string>();
  get length() { return this.items.size; }
  clear() { this.items.clear(); }
  getItem(key: string) { return this.items.get(String(key)) ?? null; }
  key(index: number) { return [...this.items.keys()][index] ?? null; }
  removeItem(key: string) { this.items.delete(String(key)); }
  setItem(key: string, value: string) { this.items.set(String(key), String(value)); }
  [name: string]: unknown;
}

const NAMES = ['localStorage', 'sessionStorage'] as const;

const refused = (win: Window, name: (typeof NAMES)[number]): boolean => {
  try {
    void win[name].length;
    return false;
  } catch {
    return true;
  }
};

let temporary = false;

/** True once storage was replaced by memory: what the person enters is lost when the page closes. */
export const storageIsTemporary = (): boolean => temporary;

/** Returns the names it replaced. */
export const ensureStorage = (win: Window | undefined = typeof window === 'undefined' ? undefined : window): string[] => {
  if (!win) return [];
  const replaced: string[] = [];
  for (const name of NAMES) {
    if (!refused(win, name)) continue;
    Object.defineProperty(win, name, { value: new MemoryStorage(), configurable: true });
    replaced.push(name);
  }
  if (replaced.length > 0) temporary = true;
  return replaced;
};
