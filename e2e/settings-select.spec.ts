/**
 * A closed select cuts its text off without any sign: "Reducir movimiento no esencial" read as
 * "Reducir movimiento no" on a phone, which says nearly the opposite.
 */
import { test, expect } from '@playwright/test';

for (const lang of ['en', 'es-PE']) {
  test(`every choice in a Settings list is readable on a phone (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((selected) => {
      localStorage.setItem('gylio_lang', selected);
      localStorage.setItem(
        'onboardingFlowState',
        JSON.stringify({
          isOnboardingComplete: true,
          currentStep: 4,
          selections: {
            accessibility: { textStyle: 'normal', contrast: 'default', motion: 'reduced', animations: false, tts: false },
            neurodivergence: { preset: 'none', supports: [] },
            quickSetup: { starterGoal: '', monthlyBudget: '' },
            tour: { acknowledged: true, reminders: false },
          },
        }),
      );
    }, lang);
    await page.goto('./settings');
    await expect(page.locator('main select').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    const cut = await page.locator('main select').evaluateAll((selects) =>
      (selects as HTMLSelectElement[]).flatMap((select) => {
        const style = getComputedStyle(select);
        const pen = document.createElement('canvas').getContext('2d')!;
        pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        // The arrow the browser draws takes about 16px of the box.
        const room = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 16;
        return [...select.options].map((option) => option.text).filter((text) => pen.measureText(text).width > room);
      }),
    );
    expect(cut, 'these choices do not fit in their list').toEqual([]);
  });
}
