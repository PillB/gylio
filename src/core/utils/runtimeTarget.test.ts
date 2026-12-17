import { describe, expect, it, vi } from 'vitest';
import { appHref, followHashLinks, hashRoute, isArtifactTarget } from './runtimeTarget';

describe('runtime target', () => {
  it('is the artifact only for the exact value "artifact"', () => {
    expect([isArtifactTarget('artifact'), isArtifactTarget('Artifact'), isArtifactTarget(''), isArtifactTarget(undefined)]).toEqual([true, false, false, false]);
  });

  it('writes in-app links as #/route inside an artifact and as a path on the site', () => {
    expect([appHref('privacy', 'artifact', './'), appHref('/privacy', 'artifact', './'), appHref('privacy', 'web', '/gylio/')]).toEqual(['#/privacy', '#/privacy', '/gylio/privacy']);
  });

  it('reads a route from a fragment and ignores fragments that are not routes', () => {
    expect(['#/privacy', '#/tasks?x=1', '#top', '', '#/ a'].map(hashRoute)).toEqual(['/privacy', '/tasks?x=1', '/', '/', '/']);
  });
});

describe('followHashLinks', () => {
  const fakeWindow = () => {
    let handler: () => void = () => {};
    const win = {
      location: { hash: '' },
      addEventListener: (_type: string, fn: () => void) => { handler = fn; },
    };
    return { win: win as unknown as Window, change: (hash: string) => { win.location.hash = hash; handler(); } };
  };

  it('navigates the router when the fragment becomes a route, and not for other fragments', () => {
    const { win, change } = fakeWindow();
    const navigate = vi.fn();
    followHashLinks({ navigate }, 'artifact', win);
    change('#/terms');
    change('#main-content');
    expect(navigate.mock.calls).toEqual([['/terms']]);
  });

  it('listens to nothing on the site, where the browser router owns the address', () => {
    const win = { location: { hash: '' }, addEventListener: vi.fn() } as unknown as Window;
    followHashLinks({ navigate: vi.fn() }, 'web', win);
    expect(win.addEventListener).not.toHaveBeenCalled();
  });
});
