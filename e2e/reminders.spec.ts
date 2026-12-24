/**
 * A calendar reminder, start to finish in a real browser: the field, the save, what appears on screen and what the
 * browser is asked to show. Calendar reminders were once saved and never shown.
 */
import { test, expect, type Page } from '@playwright/test';

async function seed(page: Page) {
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
}

/** The value a datetime-local field takes, `minutes` from now on the browser's clock. */
const inMinutes = (page: Page, minutes: number) =>
  page.evaluate((ahead) => {
    const date = new Date(Date.now() + ahead * 60_000);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  }, minutes);

test('an event with a reminder that is due is announced once, also after a reload', async ({ page }) => {
  await seed(page);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./calendar');
  await page.getByRole('button', { name: 'Add event', exact: true }).click();
  await page.getByLabel('Title', { exact: true }).fill('Dentist');
  await page.getByLabel('Start time', { exact: true }).fill(await inMinutes(page, 10));
  await page.getByLabel('Reminder minutes before', { exact: true }).fill('15');
  await expect(page.getByText('The reminder shows while Gylio is open.')).toBeVisible();
  await page.getByRole('button', { name: 'Save event' }).click();

  const reminder = page.getByText(/Event reminder: Dentist starts at/);
  await expect(reminder, 'the reminder should appear within one check').toBeVisible({ timeout: 30_000 });

  await page.reload();
  await expect(page.getByRole('main')).toBeVisible();
  await page.waitForTimeout(2_000);
  await expect(reminder, 'the same reminder came back after a reload').toHaveCount(0);
  expect(errors).toEqual([]);
});
