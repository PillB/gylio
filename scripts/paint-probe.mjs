/**
 * Loads a page in Playwright's Chromium and reports what Lighthouse cannot when it stops at NO_FCP ("the page did not
 * paint"): whether Chromium recorded a first contentful paint, what #root holds, the console, page errors and failed
 * requests. Exit 1 when no contentful paint was recorded.
 *
 * Usage: node scripts/paint-probe.mjs http://localhost:4173/
 */
import { chromium } from '@playwright/test';

const url = process.argv[2];
if (!url) {
  console.error('Usage: node scripts/paint-probe.mjs <url>');
  process.exit(2);
}

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage();
const events = [];
page.on('console', (message) => events.push(`console.${message.type()}: ${message.text()}`));
page.on('pageerror', (error) => events.push(`pageerror: ${error.message}`));
page.on('requestfailed', (request) => events.push(`requestfailed: ${request.url()} ${request.failure()?.errorText ?? ''}`));
page.on('response', (response) => {
  if (response.status() >= 400) events.push(`HTTP ${response.status()}: ${response.url()}`);
});

let navigation = 'loaded';
try {
  await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
  // Wait for the paint entry itself: content in #root does not mean Chromium has painted it yet.
  await page.waitForFunction(
    () => performance.getEntriesByType('paint').some((entry) => entry.name === 'first-contentful-paint'),
    null,
    { timeout: 15_000 },
  );
} catch (error) {
  navigation = `stopped: ${error instanceof Error ? error.message.split('\n')[0] : error}`;
}

const state = await page
  .evaluate(() => ({
    paints: performance.getEntriesByType('paint').map((entry) => `${entry.name} ${Math.round(entry.startTime)} ms`),
    rootChildren: document.getElementById('root')?.childElementCount ?? null,
    text: document.body?.innerText.slice(0, 300) ?? '',
    visibility: document.visibilityState,
    serviceWorker: Boolean(navigator.serviceWorker?.controller),
  }))
  .catch((error) => ({ error: String(error) }));
await browser.close();

console.log(`Page: ${url}`);
console.log(`Navigation: ${navigation}`);
console.log(JSON.stringify(state, null, 2));
console.log(events.length ? events.join('\n') : 'No console messages, page errors or failed requests.');

const painted = Array.isArray(state.paints) && state.paints.some((entry) => entry.startsWith('first-contentful-paint'));
console.log(painted ? 'Chromium recorded a first contentful paint.' : 'No first contentful paint was recorded.');
process.exit(painted ? 0 : 1);
