/**
 * Where this build runs. `web` is the site and PWA at gylio.app. `artifact` is the single-file build
 * (`npm run build:artifact`) that a Claude artifact can host: one HTML file in a sandboxed frame with no address of
 * its own, so no service worker, no path routing and no files fetched by relative address.
 */
export type RuntimeTarget = 'web' | 'artifact';

export const runtimeTarget = (value: string | undefined = import.meta.env.VITE_TARGET): RuntimeTarget =>
  value === 'artifact' ? 'artifact' : 'web';

export const isArtifactTarget = (value?: string): boolean => runtimeTarget(value) === 'artifact';

/** A same-app address as an `href`: a hash route inside the artifact (there is no path to navigate to), a path elsewhere. */
export const appHref = (route: string, target: string | undefined = import.meta.env.VITE_TARGET, base: string = import.meta.env.BASE_URL): string => {
  const clean = route.replace(/^\/+/, '');
  return isArtifactTarget(target) ? `#/${clean}` : `${base}${clean}`;
};

/** `#/privacy` -> `/privacy`; anything that is not a #/route (empty, `#top`) -> `/`. */
export const hashRoute = (hash: string): string => (/^#\/[^\s]*$/.test(hash) ? hash.slice(1) : '/');

type Navigable = { navigate: (to: string) => unknown };

/**
 * In an artifact, plain `<a href="#/privacy">` links change only the fragment, which the in-memory router does not
 * watch. This sends such a change to the router and returns the router. A no-op outside an artifact.
 */
export const followHashLinks = <T extends Navigable>(
  router: T,
  target: string | undefined = import.meta.env.VITE_TARGET,
  win: Pick<Window, 'addEventListener' | 'location'> | undefined = typeof window === 'undefined' ? undefined : window
): T => {
  if (!isArtifactTarget(target) || !win) return router;
  win.addEventListener('hashchange', () => {
    if (/^#\/[^\s]*$/.test(win.location.hash)) router.navigate(hashRoute(win.location.hash));
  });
  return router;
};
