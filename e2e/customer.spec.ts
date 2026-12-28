import { expect, test } from '@playwright/test';
import { bookButton, bookTable, heading, newCustomer, ORIGIN, PASSWORD, pickTime, plan, read, signIn, unique, watchConsole } from './support.ts';

test('a visitor plans a visit, registers on the way, books, and cancels', async ({ page }) => {
  test.setTimeout(60_000);
  const noProblems = watchConsole(page);
  await page.goto('/');
  await page.getByRole('searchbox').fill('paratha junc');
  await page.getByRole('link', { name: /Paratha Junction/ }).click();
  await page.getByRole('button', { name: 'Add Aloo pyaaz paratha' }).click();
  await page.getByRole('button', { name: 'One more Aloo pyaaz paratha' }).click();
  await pickTime(page);
  await page.getByRole('button', { name: 'One more People' }).click();
  // A larger party has to choose its time again.
  await expect(page.getByText('No time chosen')).toBeVisible();
  await pickTime(page);
  await page.getByRole('link', { name: 'Review booking' }).click();

  await expect(page.getByLabel('Bill').getByText('Advance, simulated')).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^Arriving/)).toContainText('Tomorrow');
  await page.getByRole('link', { name: 'Sign in to book' }).click();
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill('Asha Rao');
  await page.getByLabel('Email').fill(`asha-${unique()}@example.com`);
  await page.getByLabel('Mobile number').fill('12345');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Enter a 10-digit Indian mobile number')).toBeVisible();
  await page.getByLabel('Mobile number').fill('98765 43210');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(heading(page, 'Review your booking')).toBeVisible();
  await page.getByLabel(/Note for the restaurant/).fill('Birthday, please keep a corner table');
  await bookButton(page).click();
  await expect(page.getByText('Sent to Paratha Junction. Your seats are held while they confirm.')).toBeVisible();
  await expect(page.getByText(/3 people$/)).toBeVisible();
  await page.reload();
  await expect(page.getByText('Birthday, please keep a corner table')).toBeVisible();

  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel booking' }).click();
  await expect(page.getByText(/advance returned/i)).toBeVisible();
  await page.getByRole('link', { name: 'My bookings' }).first().click();
  await page.getByRole('link', { name: 'Past' }).click();
  await expect(page.getByRole('link', { name: /Paratha Junction/ })).toContainText('Cancelled');
  noProblems();
});

test('a failed sign-in says so', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('customer@demo.example');
  await page.getByLabel('Password').fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('do not match');
});

test('a plan is for one restaurant, and asks before switching', async ({ page }) => {
  await page.goto('/r/udaya-tiffin-room');
  await page.getByRole('button', { name: 'Add Filter coffee' }).click();
  await page.goto('/r/konkan-lunch-home');
  await page.getByRole('button', { name: 'Add Sol kadhi' }).click();
  const dialog = page.getByRole('dialog', { name: 'Switch to Konkan Lunch Home?' });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Add Sol kadhi' }).click();
  await dialog.getByRole('button', { name: 'Switch' }).click();
  await expect(page.getByText(/^1 dish, ₹/)).toBeVisible();
});

test('a price change while reviewing is shown, not silently charged', async ({ page, browser }) => {
  await newCustomer(page);
  await plan(page, 'paratha-junction', 'Sweet lassi');
  const total = page.locator('.bill-total dd');
  const before = await total.textContent();

  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, 'admin');
  const restaurants = await read<{ id: string; slug: string }[]>(admin, '/manage');
  const rid = restaurants.find((r) => r.slug === 'paratha-junction')!.id;
  const menu = await read<{ id: string; name: string }[]>(admin, `/manage/${rid}/menu`);
  const lassi = menu.find((i) => i.name === 'Sweet lassi')!;
  const res = await admin.request.patch(`/api/v1/manage/${rid}/menu/${lassi.id}`, { headers: { Origin: ORIGIN }, data: { price: 9000 } });
  expect(res.status()).toBe(200);

  await bookButton(page).click();
  await expect(page.getByRole('alert')).toContainText('price has changed');
  await expect(total).toHaveText('₹94.50');
  expect(before).not.toBe('₹94.50');
  await bookButton(page).click();
  await expect(heading(page, 'Paratha Junction')).toBeVisible();
});

test('a lost reply and an impatient double click still make one booking', async ({ page }) => {
  await newCustomer(page);
  await plan(page, 'paratha-junction', 'Rajma chawal', 1);
  let dropped = false;
  await page.route('**/api/v1/bookings', async (route) => {
    if (route.request().method() !== 'POST' || dropped) return route.continue();
    dropped = true;
    await route.fetch(); // The server receives it...
    await route.abort(); // ...but the browser never hears back.
  });
  await bookButton(page).click();
  await expect(page.getByRole('alert')).toContainText('could not reach the server');
  await bookButton(page).dblclick();
  await expect(heading(page, 'Paratha Junction')).toBeVisible();
  const { meta } = await (await page.request.get('/api/v1/bookings')).json();
  expect(meta.total).toBe(1);
});

test('offline, outage and expired sessions explain themselves', async ({ page, context }) => {
  await newCustomer(page);
  await plan(page, 'paratha-junction', 'Gobi paratha', 2);
  await context.setOffline(true);
  await bookButton(page).click();
  await expect(page.getByRole('alert')).toContainText('You are offline');
  // Without the background requests, which may notice the ended session just before the click does.
  await page.route(/\/api\/v1\/(live|bookings\?view)/, (route) => route.abort());
  await context.setOffline(false);
  await context.clearCookies();
  await bookButton(page).click();
  await expect(page.getByRole('link', { name: 'Sign in to book' })).toBeVisible();

  await page.route('**/api/v1/restaurants?**', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: '{"error":{"code":"INTERNAL","message":"Something went wrong on our side.","requestId":"x"}}',
    }),
  );
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Something went wrong');
  await page.unroute('**/api/v1/restaurants?**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('link', { name: /Udaya/ })).toBeVisible();
});

test('one guest cannot open another’s booking', async ({ page, browser }) => {
  await newCustomer(page);
  await bookTable(page, 'paratha-junction', 'Chole kulche', 3);
  const other = await (await browser.newContext()).newPage();
  await newCustomer(other);
  await other.goto(page.url());
  await expect(other.getByRole('alert')).toBeVisible();
  await expect(other.getByText('Chole kulche')).toHaveCount(0);
});

test('profile and password can be changed', async ({ page }) => {
  const email = await newCustomer(page);
  await page.goto('/account');
  await page.getByLabel('Name').fill('New Name');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await page.getByLabel('Current password').fill(PASSWORD);
  await page.getByLabel('New password').fill('a different password');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Password changed.')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out on this device' }).click();
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a different password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('link', { name: 'My bookings' })).toBeVisible();
});

test('regression: signing out updates the whole page at once and stops asking for news', async ({ page }) => {
  await newCustomer(page);
  await page.goto('/join');
  await expect(page.getByRole('link', { name: 'My bookings' })).toBeVisible();
  const refused: string[] = [];
  page.on('response', (r) => r.status() === 401 && refused.push(r.url()));
  await page.getByRole('button', { name: 'Sign out and continue' }).click();
  await expect(page.getByLabel('Restaurant name')).toBeVisible();
  await expect(page.getByRole('link', { name: 'My bookings' })).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Sign in' })).toBeVisible();
  // Longer than the pause between two questions.
  await page.waitForTimeout(7_000);
  expect(refused).toEqual([]);
});

test('regression: a page whose session ended elsewhere notices by itself', async ({ page }) => {
  await newCustomer(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'My bookings' })).toBeVisible();
  await page.context().clearCookies();
  await expect(page.getByRole('link', { name: 'My bookings' })).toBeHidden({ timeout: 15_000 });
});
