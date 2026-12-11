/**
 * One file of text per language, fetched when that language is first used. A visit in English never downloads the
 * Spanish text and the other way round (each is about 130 kB before compression). The service worker caches both
 * when it installs, so switching language works offline after that.
 *
 * A file that fails to download must be possible to fetch again. Chromium and Firefox fetch a failed module again
 * when it is imported again; Safari keeps the failure and answers every later import of that address with it, even
 * after a reload (WebKit bug 270357). So after a failure the next attempt imports the same file under a new address
 * (`?attempt=<n>`), and a failure at start-up is remembered for the reload the person is then offered.
 */
import { mergeCatalog } from './mergeCatalog.js';

/**
 * Which file a language code reads. Peruvian Spanish is the maintained Spanish catalogue, so every Spanish locale
 * (a browser set to `es`, `es-MX`, `es_ES`) reads it until a separate neutral-Spanish one is complete and reviewed.
 * Everything else reads English, the source catalogue.
 */
export const catalogFor = (language) => (/^es(?:[-_]|$)/i.test(String(language ?? '')) ? 'es-PE' : 'en');

/** Remembers, for this tab, which languages failed to download, so the reload offered at start-up does not repeat it. */
export const FAILED_KEY = 'gylio:catalog-failed';

const sessionMemory = () => {
  const store = () => window.sessionStorage;
  const read = () => {
    try {
      return JSON.parse(store().getItem(FAILED_KEY) ?? '{}') ?? {};
    } catch {
      return {};
    }
  };
  const write = (failed) => {
    try {
      if (Object.keys(failed).length) store().setItem(FAILED_KEY, JSON.stringify(failed));
      else store().removeItem(FAILED_KEY);
    } catch {
      // Storage refused: the failure is remembered for this page only.
    }
  };
  return { read, write };
};

/**
 * @param {object} options
 * @param {Record<string, () => Promise<{ default: { base: object, features: object } }>>} options.loaders The files as the bundler knows them.
 * @param {Record<string, string> | null} options.addresses Each file's address in the build; none in development and tests,
 *   where a failed file is simply imported again.
 * @param {(address: string) => Promise<{ default: { base: object, features: object } }>} options.importAddress
 * @param {{ read: () => Record<string, number>, write: (failed: Record<string, number>) => void }} options.memory
 * @param {(address: string | undefined) => Promise<void>} [options.waitForPreload] Waits for index.html's preload of a file.
 */
const PRELOAD_WAIT_MS = 15_000;

/**
 * Resolves once the index.html preload of this file (preloadScript.js) has loaded or failed, or at once when there is
 * none. WebKit downloads a module a second time when import() starts while its modulepreload is still in flight
 * (seen in CI: e2e/language-loading.spec.ts, after a reload). Chromium and Firefox share the request, so waiting costs
 * them nothing: the import finds the module ready. The wait is capped, so a stalled preload cannot hold the app back.
 *
 * @param {string | undefined} address The file's address in the build (absolute or root-relative).
 * @param {Document | undefined} doc
 */
export const preloadSettled = (address, doc = typeof document === 'undefined' ? undefined : document) => {
  // Only the link preloadScript.js made (it carries data-catalog), matched by resolved address: the build gives the
  // app an absolute URL and index.html a root-relative one.
  const wanted = address && doc ? new URL(address, doc.baseURI).href : undefined;
  const link = wanted ? [...doc.querySelectorAll('link[rel="modulepreload"][data-catalog]')].find((l) => l.href === wanted) : undefined;
  if (!link || link.hasAttribute('data-settled')) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, PRELOAD_WAIT_MS);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
  });
};

export const createCatalogLoader = ({ loaders, addresses, importAddress, memory, waitForPreload = preloadSettled }) => {
  /** Text already downloaded, by catalogue: asked for again, it is not fetched again. */
  const loaded = {};
  const failed = { ...memory.read() };

  const fetchFile = (code) => {
    const attempt = failed[code] ?? 0;
    if (attempt > 0 && addresses?.[code]) return importAddress(`${addresses[code]}?attempt=${attempt}`);
    return waitForPreload(addresses?.[code]).then(() => loaders[code]());
  };

  return (language) => {
    const code = catalogFor(language);
    if (!loaded[code]) {
      loaded[code] = fetchFile(code).then(
        (module) => {
          if (failed[code]) {
            delete failed[code];
            memory.write(failed);
          }
          return mergeCatalog(module.default.base, module.default.features);
        },
        (error) => {
          delete loaded[code];
          failed[code] = (failed[code] ?? 0) + 1;
          memory.write(failed);
          throw error;
        },
      );
    }
    return loaded[code];
  };
};

/**
 * Filled in by the build (vite.config.ts, catalogAddresses) with each file's final address. Left as it is in
 * development and tests, where it is not defined.
 */
// eslint-disable-next-line no-undef
const builtAddresses = typeof __GYLIO_CATALOG_ADDRESSES__ === 'undefined' ? null : __GYLIO_CATALOG_ADDRESSES__;

/** The text for a language. Rejects when its file cannot be fetched (no connection and not cached yet). */
export const loadCatalog = createCatalogLoader({
  loaders: {
    en: () => import('./catalog.en.js'),
    'es-PE': () => import('./catalog.es-PE.js'),
  },
  addresses: builtAddresses,
  importAddress: (address) => import(/* @vite-ignore */ address),
  memory: typeof window === 'undefined' ? { read: () => ({}), write: () => undefined } : sessionMemory(),
});
