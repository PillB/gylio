import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { inlineIntoHtml, stripExternalLinks, artifactCsp } from './scripts/artifact/inline.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * `npm run build:artifact` -> dist-artifact/index.html: the whole app in ONE file (script, styles, fonts, language
 * text), for hosting as a Claude artifact. See docs/ARTIFACT_APP.md for what that environment does and does not give.
 * No service worker, no manifest, no files fetched by relative address; routes live in the #fragment.
 */
const artifactHtml = (): Plugin => ({
  name: 'gylio-artifact-html',
  enforce: 'post',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => stripExternalLinks(html).replace('__GYLIO_CSP__', artifactCsp(process.env.VITE_API_BASE_URL)),
  },
  // 'post' within the hook: Vite fills in its dynamic-import helper (the __VITE_PRELOAD__ marker) in its own
  // generateBundle, which runs after a post plugin's unless this one asks to go last.
  generateBundle: { order: 'post', handler(_options, bundle) {
    const html = Object.values(bundle).find((o) => o.type === 'asset' && o.fileName === 'index.html');
    if (!html || html.type !== 'asset') throw new Error('[artifact build] index.html is missing from the bundle');
    html.source = inlineIntoHtml(String(html.source), bundle as never);
    for (const name of Object.keys(bundle)) if (name !== 'index.html') delete bundle[name];
  } },
});

export default defineConfig({
  base: './',
  publicDir: false, // the manifest and icons are for the installable site, not a single file
  define: { 'import.meta.env.VITE_TARGET': JSON.stringify('artifact') },
  // A signed-in account needs Clerk's own origin and a fixed address, neither of which an artifact has: it is the
  // local-first app. Cloud sync stays off unless VITE_API_BASE_URL names an API that allows this page's origin.
  envDir: process.env.GYLIO_ENV_DIR || path.resolve(__dirname, 'scripts/artifact/no-env'),
  plugins: [react(), artifactHtml()],
  build: {
    outDir: 'dist-artifact',
    emptyOutDir: true,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    rollupOptions: {
      input: path.resolve(__dirname, 'index.html'),
      output: { inlineDynamicImports: true, entryFileNames: 'assets/app.js' },
    },
  },
  resolve: { alias: [{ find: '/gylio/', replacement: `${path.resolve(__dirname, '.')}/` }] },
  optimizeDeps: { esbuildOptions: { loader: { '.js': 'jsx' } } },
});
