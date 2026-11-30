/**
 * Presses every visible control on every screen, once, and fails if any press throws, logs an error, makes a request
 * fail, or leaves the page without its main landmark. It is the "does every button do something sane" sweep: it does
 * not know what each control should do (the feature specs check that), only that none of them breaks the app.
 *
 * Controls are found by role and name, then pressed one at a time. After each press the test closes whatever opened
 * (Escape, then a return to the screen) so the next press starts from the same place. A control whose press moves the
 * page to another screen is counted and the sweep returns, so the screen it left is still finished.
 *
 * Runs against the local dev server only: it presses delete and reset buttons on throwaway seeded data.
 */
import { expect, test, type Page } from '@playwright/test';
import { isKnownBrowserNotice } from './helpers/browserNotices';
import { openSeedPage } from './helpers/seedPage';

const SCREENS = ['tasks', 'calendar', 'budget', 'social', 'connection-lab', 'routines', 'rewards', 'settings', 'pricing'] as const;

const INTERACTIVE =
  'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=switch], [role=checkbox], [role=menuitem], summary';

interface Control { index: number; label: string }

/** Controls worth pressing: visible, enabled, named. Unnamed ones are reported separately as an a11y defect. */
async function listControls(page: Page): Promise<{ named: Control[]; unnamed: string[] }> {
  return page.evaluate((selector) => {
    const named: Control[] = [];
    const unnamed: string[] = [];
    const seen = new Set<string>();
    document.querySelectorAll<HTMLElement>(selector).forEach((el, index) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (rect.width === 0 || rect.height === 0 || style.visibility === 'hidden' || style.display === 'none') return;
      if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return;
      const label = (
        el.getAttribute('aria-label') ||
        (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent) ||
        el.closest('label')?.textContent ||
        el.textContent ||
        el.getAttribute('title') ||
        el.getAttribute('placeholder') ||
        ''
      ).trim().replace(/\s+/g, ' ').slice(0, 60);
      const tag = `${el.tagName.toLowerCase()}:${(el as HTMLInputElement).type ?? ''}`;
      if (!label) { unnamed.push(`${tag} ${el.outerHTML.slice(0, 120)}`); return; }
      const key = `${tag}|${label}`;
      if (seen.has(key)) return;
      seen.add(key);
      named.push({ index, label: `${tag} "${label}"` });
    });
    return { named, unnamed };
  }, INTERACTIVE);
}

/** A link that leaves the app is not pressed (it would unload the page); its address is fetched instead. */
async function checkLink(page: Page, index: number, problems: string[]): Promise<boolean> {
  const href = await page.evaluate(
    ([selector, i]) => (document.querySelectorAll(selector as string)[i as number] as HTMLAnchorElement | undefined)?.href ?? null,
    [INTERACTIVE, index] as const,
  );
  if (!href || !/^https?:/.test(href)) return false;
  const url = new URL(href);
  if (url.origin !== new URL(page.url()).origin) return true; // external: not fetched from a test
  const response = await page.request.get(href);
  if (response.status() >= 400) problems.push(`link ${href} answers ${response.status()}`);
  return true;
}

async function controlState(page: Page, index: number): Promise<string | null> {
  return page.evaluate(([selector, i]) => {
    const el = document.querySelectorAll(selector as string)[i as number] as HTMLInputElement | undefined;
    if (!el) return null;
    const attribute = el.getAttribute('aria-checked') ?? el.getAttribute('aria-pressed');
    if (attribute !== null) return attribute;
    return el.type === 'checkbox' || el.type === 'radio' ? String(el.checked) : null;
  }, [INTERACTIVE, index] as const);
}

async function pressControl(page: Page, index: number): Promise<void> {
  const handle = await page.evaluateHandle(
    ([selector, i]) => document.querySelectorAll(selector as string)[i as number] ?? null,
    [INTERACTIVE, index] as const,
  );
  const el = handle.asElement();
  if (!el) return;
  const tag = await el.evaluate((node) => `${node.tagName}:${(node as HTMLInputElement).type ?? ''}`);
  await el.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => undefined);
  if (/INPUT:(text|search|email|number|date|time|tel|url|password)|TEXTAREA/.test(tag)) {
    await el.fill(/date/.test(tag) ? '2026-11-16' : /time/.test(tag) ? '09:30' : /number/.test(tag) ? '12' : 'QA sweep', { timeout: 2000 }).catch(() => undefined);
  } else if (/SELECT/.test(tag)) {
    const { values, current } = await el.evaluate((node) => ({
      values: Array.from((node as HTMLSelectElement).options).map((o) => o.value),
      current: (node as HTMLSelectElement).value,
    }));
    // Choose the last option, then put the choice back: pressing the language select would otherwise change every
    // label the rest of the sweep looks for.
    if (values.length > 1) {
      await el.selectOption(values[values.length - 1], { timeout: 2000 }).catch(() => undefined);
      await el.selectOption(current, { timeout: 2000 }).catch(() => undefined);
    }
  } else if (/INPUT:(range|color|file)/.test(tag)) {
    return;
  } else {
    await el.click({ timeout: 2000, noWaitAfter: true }).catch(() => undefined);
  }
}

test.describe('every control, once, on every screen', () => {
  test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'Presses delete and reset buttons: local throwaway data only.');
  test.setTimeout(900_000);

  for (const screen of SCREENS) {
    test(`${screen}: no press breaks the app`, async ({ page }) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() !== 'error') return;
        if (isKnownBrowserNotice(message.text())) return;
        problems.push(`console.error: ${message.text()}`);
      });
      page.on('response', (response) => {
        const url = new URL(response.url());
        if (url.hostname !== 'localhost' || response.status() < 400) return;
        // Clerk and Worker routes are absent from a local dev origin; only app assets must load.
        if (/\.(js|ts|tsx|css|json|svg|png|woff2?)$/.test(url.pathname) || url.pathname.endsWith('/')) {
          problems.push(`http ${response.status()}: ${url.pathname}`);
        }
      });
      page.on('dialog', (dialog) => { void dialog.dismiss(); });

      await page.clock.setFixedTime(new Date('2026-11-16T15:00:00Z'));
      await openSeedPage(page);
      await page.evaluate(() => {
        localStorage.setItem('gylio_lang', 'en');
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

      const open = async () => {
        await page.goto(`/gylio/${screen}`, { waitUntil: 'networkidle' });
        await expect(page.getByRole('main')).toBeVisible();
      };
      await open();

      const { named, unnamed } = await listControls(page);
      const pressed: string[] = [];
      for (const wanted of named) {
        // The page may have changed since the list was made (a form opened, a row went): find the control again by
        // its name, and skip it when it is gone rather than pressing whatever now sits at its old position.
        const now = await listControls(page);
        const control = now.named.find((candidate) => candidate.label === wanted.label);
        if (!control) { continue; }
        if (process.env.SWEEP_TRACE) console.log(`[sweep] ${screen} pressing ${control.label}`);
        const before = page.url();
        if (control.label.startsWith('a:') && (await checkLink(page, control.index, problems))) { pressed.push(control.label); continue; }
        const stateBefore = await controlState(page, control.index);
        await pressControl(page, control.index);
        pressed.push(control.label);
        // A switch or choice that changed is put back, so pressing "Gamification: Enabled" does not hide the screen
        // that the rest of the sweep still has to press.
        if (stateBefore !== null && (await controlState(page, control.index)) !== stateBefore) await pressControl(page, control.index);
        await page.keyboard.press('Escape').catch(() => undefined);
        if (page.url() !== before || (await page.getByRole('main').count()) === 0) {
          await open();
          if ((await page.getByRole('main').count()) === 0) problems.push(`no <main> after pressing ${control.label}`);
        }
      }

      test.info().annotations.push({ type: 'pressed', description: `${pressed.length} controls on ${screen}` });
      console.log(`[sweep] ${screen}: listed ${named.length}, pressed ${pressed.length}; unnamed ${unnamed.length}; skipped: ${named.filter((n) => !pressed.includes(n.label)).map((n) => n.label).join(" / ")}`);
      unnamed.forEach((u) => console.log(`[sweep] ${screen} UNNAMED ${u}`));
      expect(problems, `problems on ${screen} while pressing ${pressed.length} controls`).toEqual([]);
      expect(unnamed, `controls with no accessible name on ${screen}`).toEqual([]);
    });
  }
});
