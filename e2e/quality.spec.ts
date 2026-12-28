import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { heading, openDashboard, pickTime, plan, read, signIn, watchConsole } from './support.ts';

const WIDTHS = [360, 768, 1280, 1920];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'];

/** Mid-fade colours are not the real colours, so checks wait for entrances to finish. */
const settled = (page: Page) =>
  page.waitForFunction(
    () =>
      document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity) &&
      [...document.querySelectorAll('main *, dialog *')].every(
        (el) => !(el as HTMLElement).style?.opacity || (el as HTMLElement).style.opacity === '1',
      ),
  );
async function audit(page: Page, where: string) {
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).join(' | ')}`),
    where,
  ).toEqual([]);
}
async function inspect(page: Page, path: string, ready: () => Promise<void>) {
  await page.goto(path);
  await ready();
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} overflows sideways at ${width}px`).toBeLessThanOrEqual(0);
  }
  // Scrolled through once, so everything that appears on the way has appeared.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 500) {
      scrollTo({ top: y, behavior: 'instant' });
      await new Promise((done) => setTimeout(done, 60));
    }
    scrollTo({ top: 0, behavior: 'instant' });
  });
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await audit(page, `${path} at ${width}px`);
  }
}

type Who = 'customer' | 'owner' | 'admin' | null;
/** Path, and something that shows its content has arrived. One test each, so they spread over the workers. */
const PAGES: [Who, string, string][] = [
  [null, '/', '.card'],
  [null, '/r/udaya-tiffin-room', '.dish'],
  [null, '/register', 'form'],
  [null, '/join', '.join form'],
  [null, '/credits', '.credits li'],
  [null, '/nowhere', '.empty'],
  ['customer', '/bookings', '.visits a'],
  ['customer', '/account', 'form'],
  ['owner', '/manage/:rid/bookings', '.slip'],
  ['owner', '/manage/:rid/menu', '.item-manage'],
  ['owner', '/manage/:rid/timings', '.hours'],
  ['owner', '/manage/:rid/details', '.details'],
  ['owner', '/manage/:rid/history', 'table'],
  ['admin', '/admin/requests', '.request'],
  ['admin', '/admin/restaurants', '.row'],
  ['admin', '/admin/bookings', 'table'],
  ['admin', '/admin/accounts', 'table'],
  ['admin', '/admin/emails', '.emails li'],
  ['admin', '/admin/activity', '.activity li'],
];
for (const [who, path, content] of PAGES) {
  test(`${path} fits every width and passes accessibility checks`, async ({ page }) => {
    const noProblems = watchConsole(page);
    if (who) await signIn(page, who);
    const rid = path.includes(':rid') ? (await read<{ id: string }[]>(page, '/manage'))[0]!.id : '';
    await inspect(page, path.replace(':rid', rid), () => expect(page.locator(content).first()).toBeVisible());
    noProblems();
  });
}

test('reviewing a booking fits every width and passes accessibility checks', async ({ page }) => {
  await signIn(page, 'customer');
  await plan(page, 'udaya-tiffin-room', 'Filter coffee', 6);
  await inspect(page, '/book', () => expect(page.locator('.bill')).toBeVisible());
});
test('a booking and its dialog fit every width and pass accessibility checks', async ({ page }) => {
  await signIn(page, 'customer');
  const [booking] = await read<{ id: string }[]>(page, '/bookings');
  await inspect(page, `/bookings/${booking!.id}`, () => expect(page.locator('.bubble').first()).toBeVisible());
  await page.getByRole('button', { name: 'Running late or change time' }).click();
  await page.getByRole('button', { name: 'Choose another time or day' }).click();
  await expect(page.getByRole('dialog').locator('.slots input').nth(4)).toBeAttached();
  await audit(page, 'change time dialog');
});
test('the dish dialog passes accessibility checks', async ({ page }) => {
  await openDashboard(page, 'Udaya Tiffin Room');
  await page.getByRole('link', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Add a dish' }).click();
  await audit(page, 'dish dialog');
});

test('planning a visit works by keyboard alone, with visible focus', async ({ page }) => {
  await page.goto('/r/udaya-tiffin-room');
  await expect(heading(page, 'Udaya Tiffin Room')).toBeFocused();
  const tabTo = async (name: RegExp) => {
    for (let i = 0; i < 80; i += 1) {
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        // An overlaid radio shows its focus on the label around it.
        const shown = el.matches('input[type=radio]') ? el.closest('label')! : el;
        return { name: el.getAttribute('aria-label') ?? (shown.textContent || ''), outline: getComputedStyle(shown).outlineStyle };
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
  await tabTo(/^(Today|Tomorrow)$/);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.slots input:enabled').first()).toBeAttached();
  await tabTo(/^\d+:\d\d [ap]m$/);
  await page.keyboard.press('Space');
  await expect(page.locator('.slots input:checked')).toHaveCount(1);
  await tabTo(/^Review booking$/);
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Review your booking')).toBeFocused();
});

test('reduced motion is respected', async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage();
  await page.goto('/');
  // The two journeys are drawn finished, not travelling.
  await expect(page.locator('.lane-guest .lane-dot')).toHaveAttribute('cx', '560', { timeout: 1_000 });
  const seconds = await page.locator('.hero h1').evaluate((el) => parseFloat(getComputedStyle(el).animationDuration));
  expect(seconds).toBeLessThan(0.001);
});

test('the chosen day and time stay readable under the pointer', async ({ page }) => {
  await page.goto('/r/udaya-tiffin-room');
  await pickTime(page, 7);
  const chip = page.locator('.slots input:checked + span');
  await chip.hover();
  await expect(chip).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(chip).toHaveCSS('background-color', 'rgb(122, 20, 70)');
  await page.locator('.days input:checked + span').hover();
  await expect(page.locator('.days input:checked + span')).toHaveCSS('color', 'rgb(255, 255, 255)');
});

test('pages start at the top, and going back returns to the same place', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/');
  const card = page.locator('.card').nth(4);
  // Noted at the click itself, which may first scroll the card clear of the bottom bar.
  await card.evaluate((el) => el.addEventListener('click', () => (document.documentElement.dataset.left = String(scrollY))));
  await card.click();
  await expect(page.locator('.dish').first()).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  const left = Number(await page.evaluate(() => document.documentElement.dataset.left));
  expect(left).toBeGreaterThan(200);
  await page.goBack();
  await expect.poll(async () => Math.abs((await page.evaluate(() => scrollY)) - left)).toBeLessThan(5);
  // A different address opened in the same tab does not inherit this position.
  await page.goto('/join');
  await expect(page.locator('.join form')).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});
