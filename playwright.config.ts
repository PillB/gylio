import { defineConfig, devices } from '@playwright/test';
import { builtSitePort, builtSiteUrl } from './e2e/helpers/builtSite';

// PLAYWRIGHT_PORT lets a second checkout (for example a git worktree) run its own
// dev server. Without it, a run would reuse another checkout's server on 5173 and
// test that code instead.
const port = Number(process.env.PLAYWRIGHT_PORT) || 5173;
const localBaseUrl = `http://localhost:${port}/gylio/`;
const baseURL = process.env.PLAYWRIGHT_BASE_URL || localBaseUrl;
const isRemoteTarget = Boolean(process.env.PLAYWRIGHT_BASE_URL);

export default defineConfig({
  testDir: './e2e',
  // Reference images for e2e/visual.spec.ts are kept in the Actions cache, not in git (see that spec).
  ...(process.env.VISUAL_BASELINES ? { snapshotPathTemplate: `${process.env.VISUAL_BASELINES}/{arg}{ext}` } : {}),
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never' }]]
    : 'list',
  use: {
    baseURL,
    // A registered service worker can answer navigations from cache, which
    // turned the static seeding page into an app boot and raced the fixtures.
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
  },
  // Every spec runs in all three engines. CI runs Chromium in one job and Firefox and WebKit (Safari's engine) in
  // another; `npx playwright install` fetches all three for a local run, or pick one with --project.
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: isRemoteTarget
    ? undefined
    : [
        {
          command: `npm run dev -- --port ${port} --strictPort`,
          url: localBaseUrl,
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
        },
        // A built copy, for what the dev server cannot show: the service worker and starting offline.
        {
          command: `npx vite build --outDir .playwright-dist --emptyOutDir --logLevel warn && npx vite preview --outDir .playwright-dist --port ${builtSitePort} --strictPort`,
          url: builtSiteUrl,
          reuseExistingServer: !process.env.CI,
          timeout: 180_000,
        },
      ],
});
