/** A long task title once squeezed its checkbox into a sliver a few pixels wide on a phone. */
import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

test('a long title wraps beside a checkbox that keeps its size', async ({ page }) => {
  await page.addInitScript(() => {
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
  });
  await page.goto('./tasks');
  const title = 'Call the bank to ask about the claim that is still pending on the credit card statement';
  await page.locator('main input[type="text"]').first().fill(title);
  await page.keyboard.press('Enter');

  const box = page.locator('main label', { hasText: title }).locator('span[aria-hidden]').first();
  await expect(box).toBeVisible();
  const size = (await box.boundingBox())!;
  expect(size.width, 'the box should stay square').toBeCloseTo(size.height, 0);
});
