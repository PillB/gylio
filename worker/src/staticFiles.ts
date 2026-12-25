import { SECURITY_HEADERS } from './securityHeaders.ts';

/** Cloudflare's `_headers` limits for static assets: 100 rules, 2,000 characters per line (docs read 27 Oct 2026). */
export const HEADERS_MAX_RULES = 100;
export const HEADERS_MAX_LINE = 2000;
const SECURITY_TXT_LIFETIME_DAYS = 300;

const ruleLines = (path: string, headers: Record<string, string>): string[] => [
  path,
  ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`),
];

/** The page's own CSP, read from index.html's meta tag, so the build has one source of truth (csp.config.js). */
export const extractPageCsp = (html: string): string | null => {
  const tag = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i.exec(html);
  return tag ? tag[1] : null;
};

/**
 * A header cannot carry what a meta tag ignores: frame-ancestors. So the header is the meta policy, unchanged,
 * plus frame-ancestors 'none' (the same intent as X-Frame-Options: DENY). Both are enforced and the browser takes
 * the intersection, so this adds no source and cannot block anything the meta tag already allows.
 */
export const headerCsp = (pageCsp: string): string => `${pageCsp}; frame-ancestors 'none'`;

/** `_headers` for the built site. Pass the page CSP (from extractPageCsp) to send it as a header too. */
export const buildHeadersFile = (pageCsp?: string | null): string => {
  const blocks = [
    ruleLines('/*', pageCsp ? { ...SECURITY_HEADERS, 'Content-Security-Policy': headerCsp(pageCsp) } : SECURITY_HEADERS),
    ruleLines('/assets/*', { 'Cache-Control': 'public, max-age=31536000, immutable' }),
    ruleLines('/service-worker.js', { 'Cache-Control': 'no-cache' }),
    // The service worker's file list changes with every build; a cached copy would name files that are gone.
    ruleLines('/precache.json', { 'Cache-Control': 'no-cache' }),
    ruleLines('/.well-known/security.txt', { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' }),
  ];
  const text = `${blocks.map((b) => b.join('\n')).join('\n\n')}\n`;
  checkHeadersFile(text);
  return text;
};

/** Throws when the file would exceed what Cloudflare accepts, so the build fails instead of the deploy. */
export const checkHeadersFile = (text: string): void => {
  const lines = text.split('\n');
  const tooLong = lines.find((line) => line.length > HEADERS_MAX_LINE);
  if (tooLong) throw new Error(`_headers has a line over ${HEADERS_MAX_LINE} characters`);
  const rules = lines.filter((line) => line.length > 0 && !/^\s/.test(line)).length;
  if (rules > HEADERS_MAX_RULES) throw new Error(`_headers has ${rules} rules; the limit is ${HEADERS_MAX_RULES}`);
};

/** RFC 9116 security.txt. Expires is build time plus 300 days, so a stale file is visibly stale. */
export const buildSecurityTxt = (now: Date): string => {
  const expires = new Date(now.getTime() + SECURITY_TXT_LIFETIME_DAYS * 24 * 60 * 60 * 1000);
  return [
    'Contact: mailto:security@gylio.app',
    `Expires: ${expires.toISOString()}`,
    'Preferred-Languages: en, es',
    'Canonical: https://gylio.app/.well-known/security.txt',
    '',
  ].join('\n');
};
