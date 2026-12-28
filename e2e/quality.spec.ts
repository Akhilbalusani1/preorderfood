import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { fillTicket, heading, pickTime, signIn, watchConsole } from './support.ts';

const WIDTHS = [360, 768, 1280, 1920];

async function inspect(page: Page, path: string, ready: () => Promise<void>) {
  await page.goto(path);
  await ready();
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} overflows sideways at ${width}px`).toBeLessThanOrEqual(0);
  }
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
    expect(
      violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
      `${path} at ${width}px`,
    ).toEqual([]);
  }
}

test('visitor pages fit every width and pass accessibility checks', async ({ page }) => {
  const noProblems = watchConsole(page);
  await inspect(page, '/', () => expect(page.locator('.board-row').first()).toBeVisible());
  await inspect(page, '/k/udaya-tiffin-room', () => expect(page.locator('.item').first()).toBeVisible());
  await page.getByRole('button', { name: /^Add / }).first().click();
  await inspect(page, '/checkout', () => expect(page.locator('.bill')).toBeVisible());
  await inspect(page, '/register', () => expect(page.getByLabel('Password')).toBeVisible());
  await inspect(page, '/nowhere', () => expect(heading(page, 'Page not found')).toBeVisible());
  noProblems();
});

test('customer pages fit every width and pass accessibility checks', async ({ page }) => {
  await signIn(page, 'customer');
  await inspect(page, '/orders', () => expect(page.locator('.board-row').first()).toBeVisible());
  const href = await page.locator('.board-row').first().getAttribute('href');
  await inspect(page, href!, () => expect(page.locator('.steps')).toBeVisible());
  await inspect(page, '/account', () => expect(page.getByLabel('Name')).toBeVisible());
});

test('kitchen pages fit every width and pass accessibility checks', async ({ page }) => {
  await signIn(page, 'staff');
  await page.goto('/kitchen');
  await expect(page.locator('.lanes')).toBeVisible();
  const base = page.url().replace(/\/orders$/, '');
  await inspect(page, `${base}/orders`, () => expect(page.locator('.lanes')).toBeVisible());
  await inspect(page, `${base}/menu`, () => expect(page.locator('.item').first()).toBeVisible());
  await inspect(page, `${base}/settings`, () => expect(page.locator('.hours')).toBeVisible());
});

test('admin pages and dialogs fit every width and pass accessibility checks', async ({ page }) => {
  await signIn(page, 'admin');
  await inspect(page, '/admin', () => expect(page.locator('table')).toBeVisible());
  await inspect(page, '/admin/activity', () => expect(page.locator('table')).toBeVisible());
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Add a kitchen' }).click();
  // Mid-fade colours are not the real colours.
  await page.locator('dialog').evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  const { violations } = await new AxeBuilder({ page }).include('dialog').analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
});

test('ordering works by keyboard alone, with visible focus', async ({ page }) => {
  await page.goto('/k/udaya-tiffin-room');
  await expect(heading(page, 'Udaya Tiffin Room')).toBeFocused();
  const tabTo = async (name: RegExp) => {
    for (let i = 0; i < 60; i += 1) {
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        return { name: el.getAttribute('aria-label') ?? el.textContent ?? '', outline: getComputedStyle(el).outlineStyle };
      });
      if (name.test(focused.name)) {
        expect(focused.outline).toBe('solid');
        return;
      }
    }
    throw new Error(`Never reached ${name}`);
  };
  await tabTo(/^Add Benne/);
  await page.keyboard.press('Enter');
  await tabTo(/Choose a pickup time/);
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Your ticket')).toBeFocused();
  await page.locator('.days input').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.days input').nth(1)).toBeChecked();
  await expect(page.locator('.slots input').first()).toBeEnabled();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(page.locator('.slots input').first()).toBeChecked();
});

test('reduced motion is respected', async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage();
  await page.goto('/k/udaya-tiffin-room');
  await page.getByRole('button', { name: 'Add Benne masala dosa' }).click();
  const seconds = await page.locator('.stepper output').evaluate((el) => parseFloat(getComputedStyle(el).animationDuration));
  expect(seconds).toBeLessThan(0.001);
});

test('regression: the chosen day and time stay readable under the pointer', async ({ page }) => {
  await fillTicket(page, 'udaya-tiffin-room', 'Filter coffee');
  await pickTime(page);
  for (const group of ['.days', '.slots']) {
    await page.locator(`${group} input:checked`).hover();
    const chip = page.locator(`${group} input:checked + span`);
    await expect(chip).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(chip).toHaveCSS('background-color', 'rgb(11, 90, 60)');
  }
});
