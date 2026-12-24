/** Each first-run step opened part-way down, where the last step's button had been. */
import { test, expect } from '@playwright/test';

test('every setup step opens at its title, and the app opens at its top', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('./onboarding');
  const title = page.locator('main h2').first();
  for (const step of [2, 3]) {
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText(`Step ${step} of 3`)).toBeVisible();
    await expect(title).toBeInViewport();
    await expect(title).toBeFocused();
  }
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page).toHaveURL(/tasks$/);
  await expect(page.getByRole('banner')).toBeInViewport();
});
