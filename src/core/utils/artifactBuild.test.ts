// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { artifactCsp, inlineIntoHtml, stripExternalLinks } from '../../../scripts/artifact/inline.mjs';

describe('single-file inlining', () => {
  const bundle = {
    'assets/app.js': { type: 'chunk', code: 'console.log("</script><!--")' },
    'assets/app.css': { type: 'asset', source: 'a{color:red}' },
  };

  it('puts script and stylesheet in the page, and cannot be ended early by the code it carries', () => {
    const html = inlineIntoHtml(
      '<link rel="stylesheet" href="./assets/app.css"><script type="module" crossorigin src="./assets/app.js"></script>',
      bundle
    );
    expect(html).toContain('<style>a{color:red}</style>');
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(html).not.toMatch(/\ssrc=|\shref=/);
  });

  it('fails naming the file when the page refers to something the bundle lacks', () => {
    expect(() => inlineIntoHtml('<script src="./assets/gone.js"></script>', bundle)).toThrow(/gone\.js.*have: assets\/app\.js/);
  });

  it('drops manifest, icon and preload links that would 404 inside one file', () => {
    expect(stripExternalLinks('<link rel="manifest" href="/manifest.json" /><link rel="icon" href="/f.svg"><meta charset="x">')).toBe('<meta charset="x">');
  });

  it('allows no network unless an API origin is given, and then only that origin', () => {
    expect(artifactCsp('')).toContain("connect-src 'none'");
    expect(artifactCsp('https://gylio.app/api')).toContain('connect-src https://gylio.app;');
    expect(artifactCsp('')).not.toContain('unsafe-eval');
  });
});

describe('npm run build:artifact', () => {
  const out = mkdtempSync(path.join(tmpdir(), 'gylio-artifact-'));
  afterAll(() => rmSync(out, { recursive: true, force: true }));

  it('writes one self-contained index.html with nothing left to fetch', { timeout: 120_000 }, () => {
    const root = path.resolve(__dirname, '../../..');
    execFileSync('npx', ['vite', 'build', '--config', 'vite.artifact.config.ts', '--outDir', out], { cwd: root, stdio: 'pipe' });
    const files = readdirSync(out);
    expect(files, `files in ${out}`).toEqual(['index.html']);
    const html = readFileSync(path.join(out, 'index.html'), 'utf8');
    // Each of these made the first sandbox run fail or would fail on a real host.
    expect({
      leftoverPreloadMarker: html.includes('__VITE_PRELOAD__'),
      externalScriptOrStyle: /<script[^>]*\ssrc=|<link[^>]*rel=["']stylesheet/i.test(html),
      overArtifactSizeLimit: Buffer.byteLength(html) > 16_000_000, // the Artifact page limit
    }).toEqual({ leftoverPreloadMarker: false, externalScriptOrStyle: false, overArtifactSizeLimit: false });
  });
});
