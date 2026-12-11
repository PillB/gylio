/**
 * A person's first week and first month, played day by day on a clock the test moves. After every step the test
 * opens each screen and checks that the screens still tell one story: the task that was added is where it was, the
 * points on Rewards match what was finished, the budget kept its figures, the routine is still due or done. A defect
 * that only shows on the second screen after the first one changed (a link that did not save, a total that did not
 * follow) is the kind this is for; the feature specs each look at one screen.
 *
 * Local dev server only, with throwaway data in a fresh browser profile.
 */
import { expect, test, type Page } from '@playwright/test';
import { isKnownBrowserNotice } from './helpers/browserNotices';
import { openSeedPage } from './helpers/seedPage';

const SCREENS = ['tasks', 'calendar', 'budget', 'social', 'connection-lab', 'routines', 'rewards', 'settings'] as const;

function watch(page: Page): string[] {
  const problems: string[] = [];
  // Finishing the last task of the day opens a celebration card a moment later (a timer in TaskList). It is a real
  // part of the flow; a person closes it, so the simulation does too, whenever it appears.
  void page.addLocatorHandler(page.getByRole('button', { name: /keep going/i }), (button) => button.click());
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !isKnownBrowserNotice(message.text())) problems.push(`console.error: ${message.text()}`);
  });
  return problems;
}

/** Opens a screen through the navigation bar, as a person does, and waits for its content. */
async function go(page: Page, screen: (typeof SCREENS)[number]) {
  const control = page.locator(`[data-tour="nav-${screen}"]`);
  await expect(control, `navigation button for ${screen}`).toBeVisible();
  await control.click();
  await expect(page).toHaveURL(new RegExp(`/${screen}/?$`));
  await expect(page.getByRole('main')).toBeVisible();
}

/** Every screen opens, exactly one navigation button is selected, and nothing says "undefined" or shows a raw key. */
async function everyScreenStillWorks(page: Page, after: string) {
  for (const screen of SCREENS) {
    await go(page, screen);
    await expect(page.locator('[data-tour="nav-bar"] button[aria-pressed="true"]'), `${screen} after ${after}`).toHaveCount(1);
    const text = await page.getByRole('main').innerText();
    expect(text, `${screen} after ${after}`).not.toMatch(/\bundefined\b|\bNaN\b|\[object Object\]|\b[a-z]+\.[a-z]+\.[A-Za-z.]+\b/);
  }
}

const dayAt = (isoDay: string) => new Date(`${isoDay}T15:00:00Z`);

/** Moves the clock to another day and reopens the app, as a person coming back the next morning does. */
async function nextDay(page: Page, isoDay: string, screen: (typeof SCREENS)[number] = 'tasks') {
  await page.clock.setFixedTime(dayAt(isoDay));
  await page.goto(screen, { waitUntil: 'networkidle' });
  await expect(page.getByRole('main')).toBeVisible();
}

async function addTask(page: Page, title: string) {
  await go(page, 'tasks');
  await page.locator('input[id="new-task"]').fill(title);
  await page.locator('[data-tour="task-submit"]').click();
  await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
}

async function finishTask(page: Page, title: string) {
  await go(page, 'tasks');
  const row = page.locator('[role="listitem"]').filter({ hasText: title }).first();
  const box = row.locator('input[type="checkbox"]').first();
  await box.click();
  await expect(box).toBeChecked();
}

/**
 * Reads Rewards once its figures are on screen. The navigation changes the address before the new screen has drawn,
 * so waiting for "Loading…" to be absent can pass on the previous screen (CI on main, 2026-12-08: the text read was
 * Tasks), or just before Rewards starts loading (the retry read "Loading…"). The progress panel only renders after
 * Rewards has loaded its figures, so it is the signal to wait for.
 */
async function rewardsText(page: Page): Promise<string> {
  await go(page, 'rewards');
  const main = page.getByRole('main');
  await expect(main.locator('[data-tour="rewards-progress"]'), 'Rewards progress panel after loading').toBeVisible();
  await expect(main.getByText('Loading…'), 'Rewards still loading').toHaveCount(0);
  return (await main.innerText()).replace(/\s+/g, ' ');
}

test.describe('a first week and a first month, one screen after another', () => {
  test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'Writes to the browser profile: local throwaway data only.');
  test.setTimeout(300_000);

  test('first week: set up, finish one task a day, skip a day, come back', async ({ page }) => {
    const problems = watch(page);
    await page.clock.setFixedTime(dayAt('2026-11-02'));
    await openSeedPage(page);
    await page.evaluate(() => localStorage.setItem('gylio_lang', 'en'));

    // First-time setup, with the one optional task.
    await page.goto('onboarding');
    await page.getByRole('button', { name: /next/i }).click();
    await page.getByLabel(/first task.*optional/i).fill('Plan my week');
    await page.getByRole('button', { name: /next/i }).click();
    await page.getByRole('button', { name: /finish/i }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(page.getByText('Plan my week', { exact: true })).toBeVisible();
    await everyScreenStillWorks(page, 'first-time setup');

    // Monday: a second task, finish the first. Rewards must show progress and a one-day streak.
    await addTask(page, 'Call the dentist');
    await finishTask(page, 'Plan my week');
    const monday = await rewardsText(page);
    expect(monday, 'Rewards after finishing the first task').toMatch(/Task completion streak: 1 day(?!s)/);
    await everyScreenStillWorks(page, 'first task finished');
    await go(page, 'tasks');
    await expect(page.getByText('Call the dentist', { exact: true }).first()).toBeVisible();

    // A routine, due today, then done. It must not leak into or out of the task list.
    await go(page, 'routines');
    await page.getByLabel(/^Routine name/).fill('Morning stretch');
    await page.getByRole('button', { name: 'Add routine', exact: true }).click();
    await expect(page.getByText('Morning stretch', { exact: true }).first()).toBeVisible();
    await everyScreenStillWorks(page, 'routine added');
    await go(page, 'tasks');
    await expect(page.getByText('Morning stretch', { exact: true })).toHaveCount(0);

    // Tuesday and Wednesday: one task each day. The streak follows. Monday's unfinished task is not on Today any
    // more, and must not be lost: Upcoming lists it as overdue.
    await nextDay(page, '2026-11-03');
    await addTask(page, 'Book flights');
    await finishTask(page, 'Book flights');
    await page.getByRole('tab', { name: 'Upcoming' }).click().catch(() => page.getByRole('button', { name: 'Upcoming' }).click());
    await expect(page.getByText('Overdue', { exact: true })).toBeVisible();
    await expect(page.getByText('Call the dentist', { exact: true })).toBeVisible();
    await nextDay(page, '2026-11-04');
    await addTask(page, 'Water the plants');
    await finishTask(page, 'Water the plants');
    expect(await rewardsText(page), 'Rewards after three days in a row').toMatch(/Task completion streak: 3 days\b/);
    await everyScreenStillWorks(page, 'three days in a row');

    // Thursday and Friday pass with the app closed; Saturday the person returns. Nothing is lost, nothing scolds.
    await nextDay(page, '2026-11-07');
    await everyScreenStillWorks(page, 'two days away');
    const back = await rewardsText(page);
    expect(back, 'Rewards after a gap').not.toMatch(/\bfail|\blost\b|\bbroke|\bshame/i);
    await go(page, 'tasks');
    await page.getByRole('tab', { name: 'Upcoming' }).click().catch(() => page.getByRole('button', { name: 'Upcoming' }).click());
    await expect(page.getByText('Call the dentist', { exact: true })).toBeVisible();

    // A reload keeps the same story: the open task is still there and the gap did not reset the points.
    await page.reload();
    await page.getByRole('tab', { name: 'Upcoming' }).click().catch(() => page.getByRole('button', { name: 'Upcoming' }).click());
    await expect(page.getByText('Call the dentist', { exact: true })).toBeVisible();
    expect(await rewardsText(page), 'points after a reload').toMatch(/Level 1\s+\d+ XP \/ 100 XP/);
    expect(problems).toEqual([]);
  });

  test('first month: a budget kept per month, a transaction, the next month starts empty and the last one is intact', async ({ page }) => {
    const problems = watch(page);
    await page.clock.setFixedTime(dayAt('2026-11-02'));
    await openSeedPage(page);
    await page.evaluate(() => {
      localStorage.setItem('gylio_lang', 'en');
      localStorage.setItem('onboardingFlowState', JSON.stringify({
        isOnboardingComplete: true, currentStep: 4,
        selections: {
          accessibility: { textStyle: 'normal', contrast: 'default', motion: 'reduced', animations: false, tts: false },
          neurodivergence: { preset: 'none', supports: [] }, quickSetup: { starterGoal: '', monthlyBudget: '' }, tour: { acknowledged: true, reminders: false },
        },
      }));
    });
    await page.goto('budget', { waitUntil: 'networkidle' });

    const period = page.getByLabel(/^period$/i);
    const income = page.locator('[data-tour="budget-income"]');
    await period.fill('2026-11');
    await page.getByRole('button', { name: /open budget/i }).click();
    await income.getByLabel(/^income source/i).fill('Salary');
    await income.getByLabel(/^amount/i).fill('3000');
    await income.getByRole('button', { name: /add income/i }).click();
    await page.getByRole('button', { name: /quick-start with 8/i }).click();
    await expect(page.locator('main').getByText(/1,?150\.00/).filter({ visible: true }).first()).toBeVisible();
    await page.getByLabel(/^amount/i).nth(1).fill('85.50');
    await page.locator('select').filter({ hasText: 'Select category' }).selectOption({ label: 'Food & Groceries' });
    await page.getByLabel(/^date/i).first().fill('2026-11-02');
    await page.getByRole('button', { name: /add transaction/i }).click();
    await expect(page.getByText(/85\.50\s*\/\s*300\.00/).filter({ visible: true }).first()).toBeVisible();
    await everyScreenStillWorks(page, 'november budget');

    // Every screen has been visited; the figures are the same when the person comes back to the budget.
    await go(page, 'budget');
    await period.fill('2026-11');
    await expect(page.getByText(/85\.50\s*\/\s*300\.00/).filter({ visible: true }).first()).toBeVisible();

    // December: a new month is empty, and November is untouched after a reload and a day count of 30.
    await nextDay(page, '2026-12-01', 'budget');
    await period.fill('2026-12');
    await expect(page.getByText('Salary', { exact: true })).toHaveCount(0);
    await expect(page.getByText(/85\.50\s*\/\s*300\.00/).filter({ visible: true })).toHaveCount(0);
    await period.fill('2026-11');
    await expect(page.getByText('Salary', { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText(/85\.50\s*\/\s*300\.00/).filter({ visible: true }).first()).toBeVisible();
    await everyScreenStillWorks(page, 'month rolled over');
    expect(problems).toEqual([]);
  });
});
