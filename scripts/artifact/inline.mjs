/** Pure helpers for the single-file artifact build (vite.artifact.config.ts); tested in inline.test.ts. */
/* global URL */

/** `</script` inside inlined code would end the tag early. */
const safeScript = (code) => code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const safeStyle = (css) => css.replace(/<\/(style)/gi, '<\\/$1');
const text = (output) => (typeof output.code === 'string' ? output.code : String(output.source));
const lookup = (bundle, href) => bundle[href.replace(/^(\.\/|\/)+/, '')];

/** Removes links to files that will not exist (manifest, icons) and the module preloads of a build that has one file. */
export const stripExternalLinks = (html) =>
  html.replace(/<link\b[^>]*\brel=["'](?:manifest|icon|apple-touch-icon|modulepreload)["'][^>]*>\s*/gi, '');

/** Replaces each local script and stylesheet reference with its content. Throws on a reference it cannot find. */
export const inlineIntoHtml = (html, bundle) => {
  const missing = (href) => {
    throw new Error(`[artifact build] index.html refers to ${href}, which the bundle does not contain (have: ${Object.keys(bundle).join(', ')})`);
  };
  const scripts = html.replace(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*><\/script>/gi, (_m, href) => {
    const output = lookup(bundle, href) ?? missing(href);
    return `<script type="module">${safeScript(text(output))}</script>`;
  });
  return scripts.replace(/<link\b[^>]*\brel=["']stylesheet["'][^>]*\bhref=["']([^"']+)["'][^>]*>/gi, (_m, href) => {
    const output = lookup(bundle, href) ?? missing(href);
    return `<style>${safeStyle(text(output))}</style>`;
  });
};

const originOf = (url) => {
  try {
    return url ? new URL(url).origin : '';
  } catch {
    return '';
  }
};

/**
 * The policy written into the file itself. A meta policy cannot be removed by script in the frame (Willison, 2026-04),
 * and it only ever narrows what the host allows. Everything is inline; the only network is the optional API origin.
 */
export const artifactCsp = (apiBaseUrl = '') =>
  [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    "font-src data:",
    "img-src data: blob:",
    `connect-src ${originOf(apiBaseUrl) || "'none'"}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
