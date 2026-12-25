/**
 * Two things no single component test can see, checked on whole screens:
 * - pressing a control with the keyboard never leaves focus on nothing, even when the control removes itself;
 * - on a 320px phone with large text, no word of the app is split across two lines.
 */
import { test, expect, type Locator, type Page } from '@playwright/test';
import { premiumNeedsDevServer, unlockPremium } from './helpers/premium';

async function seed(page: Page, locale: 'en' | 'es-PE', textStyle: 'standard' | 'large') {
  await page.addInitScript(
    ({ lang, style }) => {
      localStorage.setItem('gylio_lang', lang);
      localStorage.setItem(
        'onboardingFlowState',
        JSON.stringify({
          isOnboardingComplete: true,
          currentStep: 4,
          selections: {
            accessibility: { textStyle: style, contrast: 'default', motion: 'reduced', animations: false, tts: false },
            neurodivergence: { preset: 'none', supports: [] },
            quickSetup: { starterGoal: '', monthlyBudget: '' },
            tour: { acknowledged: true, reminders: false },
          },
        })
      );
    },
    { lang: locale, style: textStyle }
  );
}

/** Words whose letters sit on more than one line, such as "Descriptio|n". */
const splitWords = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest('option, script, style') || !parent.offsetParent) continue;
      for (const match of (node.textContent ?? '').matchAll(/\p{L}{3,}/gu)) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const lines = new Set([...range.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top)));
        if (lines.size > 1) found.push(`${match[0]} in "${parent.textContent?.slice(0, 40)}"`);
      }
    }
    return [...new Set(found)];
  });

const quickStart = (page: Page) => page.locator('[data-tour="budget-categories"] button', { hasText: '⚡' });

for (const locale of ['en', 'es-PE'] as const) {
  test(`no word is split on a 320px phone with large text (${locale})`, async ({ page }) => {
    test.skip(premiumNeedsDevServer, 'needs the dev server to open the Pro screens');
    await unlockPremium(page);
    await seed(page, locale, 'large');
    await page.setViewportSize({ width: 320, height: 800 });
    for (const route of ['tasks', 'calendar', 'budget', 'social', 'connection-lab', 'routines', 'rewards', 'settings']) {
      await page.goto(`./${route}`);
      await page.locator('main h2').first().waitFor();
      if (route === 'budget') {
        await quickStart(page).click();
        await expect(quickStart(page)).toHaveCount(0);
      }
      await page.evaluate(() => document.fonts.ready);
      // Soft, so one run names every screen with a split word instead of stopping at the first.
      expect.soft(await splitWords(page), route).toEqual([]);
    }
  });
}

async function pressAndExpectFocus(page: Page, control: Locator, key: 'Enter' | 'Space' = 'Enter') {
  await control.focus();
  await page.keyboard.press(key);
  await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(false);
}

test('pressing a control that removes itself keeps focus on the screen', async ({ page }) => {
  await seed(page, 'en', 'standard');

  await page.goto('./tasks');
  const title = page.getByPlaceholder('Enter task title');
  for (const name of ['Water plants', 'Call the bank']) {
    await title.fill(name);
    await title.press('Enter');
    await expect(page.getByRole('button', { name: `Edit ${name}` })).toBeVisible();
  }
  await pressAndExpectFocus(page, page.getByRole('button', { name: 'Edit Water plants' }));
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Edit Water plants' })).toBeFocused();
  await pressAndExpectFocus(page, page.getByRole('button', { name: 'Delete Water plants' }));

  await page.goto('./calendar');
  const convert = page.getByRole('button', { name: /Call the bank/ }).first();
  await pressAndExpectFocus(page, convert);

  await page.goto('./budget');
  await pressAndExpectFocus(page, quickStart(page));
  await pressAndExpectFocus(page, page.getByRole('button', { name: 'Delete Housing' }));
});
