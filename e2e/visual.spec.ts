/**
 * Screenshot comparison of the main screens, in Chromium only, at a phone and a desktop size.
 *
 * Runs only when VISUAL_BASELINES names the folder of reference images (CI's "Screenshot comparison" step). The
 * reference images are not in git: each push to main writes them from that commit, checks that a second run matches
 * them, and keeps them in the Actions cache; a pull request compares itself with the newest main. A difference fails
 * the pull request, and the expected, actual and diff images are in the uploaded audit evidence.
 *
 * Determinism: Lima time zone, a fixed clock, English, reduced motion, animations off, fonts settled, one fixed
 * anonymous id (A/B variants are assigned from it, and the pricing page shows one), and the same Playwright image as
 * every other browser job.
 */
import { expect, test, type Page } from '@playwright/test';

const SCREENS = ['/tasks', '/calendar', '/budget', '/routines', '/settings', '/pricing'];
const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'desktop', width: 1440, height: 900 },
];
const FIXED_NOW = new Date('2026-03-04T15:00:00Z');

test.skip(!process.env.VISUAL_BASELINES, 'Screenshot comparison runs only with VISUAL_BASELINES set (CI step).');
test.use({ timezoneId: 'America/Lima', locale: 'en-US', reducedMotion: 'reduce' });

async function openSettled(page: Page, route: string) {
  await page.clock.setFixedTime(FIXED_NOW);
  await page.addInitScript(() => {
    localStorage.setItem('gylio_lang', 'en');
    localStorage.setItem('gylio:anonId', '00000000-0000-4000-8000-000000000001');
    localStorage.setItem('onboardingFlowState', JSON.stringify({
      isOnboardingComplete: true,
      currentStep: 4,
      selections: {
        accessibility: { textStyle: 'normal', contrast: 'default', motion: 'reduced', animations: false, tts: false },
        neurodivergence: { preset: 'none', supports: [] },
        quickSetup: { starterGoal: '', monthlyBudget: '' },
        tour: { acknowledged: true, reminders: false },
      },
    }));
  });
  await page.goto(`.${route}`);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
}

for (const size of SIZES) {
  test.describe(`screens at ${size.name} size`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    for (const route of SCREENS) {
      test(`${route} looks as it did on main`, async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'Reference images are taken in Chromium only.');
        await openSettled(page, route);
        await expect(page).toHaveScreenshot(`${size.name}${route.replace(/\//g, '-')}.png`, {
          fullPage: true,
          animations: 'disabled',
          caret: 'hide',
          // Anti-aliasing can move a handful of pixels between runs on the same image; a layout change moves thousands.
          maxDiffPixelRatio: 0.002,
        });
      });
    }
  });
}
