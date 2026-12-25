// Writes _headers, .well-known/security.txt and deployment.json into a built site folder.
// Usage: node scripts/write-static.ts ../dist [commit]
// deployment.json holds the commit that was built ({"git_sha": ...}, as PyArcana's build writes it), so live-check.mjs
// can tell the new deploy from the old one, and anyone can see which commit gylio.app runs.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildHeadersFile, buildSecurityTxt, extractPageCsp } from '../src/staticFiles.ts';

const [dist, commit = 'unknown'] = process.argv.slice(2);
if (!dist) {
  console.error('Usage: node scripts/write-static.ts <built-site-folder> [commit]');
  process.exit(1);
}
mkdirSync(path.join(dist, '.well-known'), { recursive: true });
const indexFile = path.join(dist, 'index.html');
const pageCsp = existsSync(indexFile) ? extractPageCsp(readFileSync(indexFile, 'utf8')) : null;
writeFileSync(path.join(dist, '_headers'), buildHeadersFile(pageCsp));
writeFileSync(path.join(dist, '.well-known', 'security.txt'), buildSecurityTxt(new Date()));
writeFileSync(path.join(dist, 'deployment.json'), `${JSON.stringify({ git_sha: commit, built_at: new Date().toISOString() })}\n`);
console.log(`Wrote _headers, .well-known/security.txt and deployment.json in ${dist}`);
