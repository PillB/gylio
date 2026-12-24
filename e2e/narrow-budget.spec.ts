import { expect, test } from '@playwright/test';

// The smallest phones: nothing on the budget may be squeezed into a column of single letters.
test.use({ viewport: { width: 320, height: 700 } });

test('month buttons and planned-versus-actual stay on readable lines at 320px', async ({ page }) => {
  const month = new Date().toISOString().slice(0, 7);
  const table = (rows: object[]) => ({ rows, nextId: rows.length + 1 });
  const db = {
    budgets: table([
      {
        id: 1,
        month,
        income: JSON.stringify([{ source: 'Job', amount: 250000 }]),
        categories: JSON.stringify([{ name: 'Rent', type: 'NEED', plannedAmount: 125000 }]),
        createdAt: new Date().toISOString(),
      },
    ]),
  };
  await page.addInitScript((data) => {
    localStorage.setItem('onboardingFlowState', JSON.stringify({ isOnboardingComplete: true, currentStep: 4, selections: { quickSetup: {}, tour: { acknowledged: true } } }));
    localStorage.setItem('gylio_sqlite', data);
  }, JSON.stringify(db));
  await page.goto('./budget');

  const lines = (locator: import('@playwright/test').Locator) =>
    locator.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
    });
  const main = page.getByRole('main');
  await expect(main.getByText('Needs', { exact: true })).toBeVisible();
  expect(await lines(main.getByText('Needs', { exact: true }))).toBe(1);
  expect(await lines(main.getByRole('button', { name: 'Delete', exact: true }).first())).toBe(1);
});
