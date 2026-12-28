import { expect, test } from '@playwright/test';
import { fillTicket, heading, newCustomer, order, ORIGIN, PASSWORD, pickTime, read, signIn, watchConsole } from './support.ts';

test('a visitor registers mid-checkout, orders, tracks and cancels', async ({ page }) => {
  const noProblems = watchConsole(page);
  await page.goto('/');
  await page.getByRole('searchbox').fill('malleshwaram');
  await page.getByRole('link', { name: /Udaya Tiffin Room/ }).click();
  await page.getByRole('button', { name: 'Add Benne masala dosa' }).click();
  await page.getByRole('button', { name: 'One more Benne masala dosa' }).click();
  await page.getByRole('button', { name: 'Add Filter coffee' }).click();
  const ticket = page.getByRole('complementary', { name: 'Your ticket' });
  await expect(ticket).toContainText('₹225');
  await ticket.getByRole('link', { name: 'Choose a pickup time' }).click();

  await expect(page.getByText('₹236.25')).toBeVisible();
  await page.reload();
  await expect(page.getByText('₹236.25')).toBeVisible();
  await page.getByRole('link', { name: 'Sign in to order' }).click();
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill('Asha Rao');
  await page.getByLabel('Email').fill(`asha-${Date.now()}@example.com`);
  await page.getByLabel('Mobile number').fill('12345');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Enter a 10-digit Indian mobile number')).toBeVisible();
  await page.getByLabel('Mobile number').fill('98765 43210');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(heading(page, 'Your ticket')).toBeVisible();
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByText('Choose a pickup time first.')).toBeVisible();
  await pickTime(page);
  await page.getByLabel(/Note for the kitchen/).fill('Less spicy');
  await page.getByRole('button', { name: 'Place order' }).click();

  await expect(page.getByText(/Order placed\. Sent to the kitchen/)).toBeVisible();
  await expect(page.getByText('Deposit, simulated')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Your note: Less spicy')).toBeVisible();
  await expect(page.getByRole('link', { name: /Ticket 0/ })).toBeVisible();

  await page.getByRole('button', { name: 'Cancel order' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel order' }).click();
  await expect(page.getByText('This order was cancelled.')).toBeVisible();
  await expect(page.getByText('Deposit returned, simulated')).toBeVisible();
  await page.getByRole('link', { name: 'My orders' }).first().click();
  await page.getByRole('button', { name: 'Past' }).click();
  await expect(page.getByRole('link', { name: /Udaya Tiffin Room/ })).toContainText('Cancelled');
  noProblems();
});

test('regression: a failed sign-in says so', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('customer@demo.example');
  await page.getByLabel('Password').fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('do not match');
});

test('a ticket holds one kitchen, and asks before replacing', async ({ page }) => {
  await page.goto('/k/udaya-tiffin-room');
  await page.getByRole('button', { name: 'Add Filter coffee' }).click();
  await page.goto('/k/konkan-lunch-home');
  await page.getByRole('button', { name: 'Add Sol kadhi' }).click();
  const dialog = page.getByRole('dialog', { name: 'Start a new ticket?' });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Add Sol kadhi' }).click();
  await dialog.getByRole('button', { name: 'Order from Konkan Lunch Home' }).click();
  await expect(page.getByRole('complementary', { name: 'Your ticket' })).toContainText('Sol kadhi');
});

test('a price change during checkout is shown, not silently charged', async ({ page, browser }) => {
  await newCustomer(page);
  await fillTicket(page, 'paratha-junction', 'Sweet lassi');
  await pickTime(page);
  await expect(page.getByText('₹73.50')).toBeVisible();

  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, 'admin');
  const kitchens = await read<{ id: string; slug: string }[]>(admin, '/staff/restaurants');
  const rid = kitchens.find((k) => k.slug === 'paratha-junction')!.id;
  const menu = await read<{ id: string; name: string }[]>(admin, `/staff/restaurants/${rid}/menu`);
  const lassi = menu.find((i) => i.name === 'Sweet lassi')!;
  await admin.request.patch(`/api/v1/staff/restaurants/${rid}/menu/${lassi.id}`, { headers: { Origin: ORIGIN }, data: { price: 9000 } });

  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByRole('alert')).toContainText('price has changed');
  await expect(page.getByText('₹94.50')).toBeVisible();
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(heading(page, /^Order /)).toBeVisible();
});

test('a lost reply and an impatient double click still make one order', async ({ page }) => {
  await newCustomer(page);
  await fillTicket(page, 'paratha-junction', 'Rajma chawal');
  await pickTime(page, 12);
  let dropped = false;
  await page.route('**/api/v1/orders', async (route) => {
    if (route.request().method() !== 'POST' || dropped) return route.continue();
    dropped = true;
    await route.fetch(); // The server receives it...
    await route.abort(); // ...but the browser never hears back.
  });
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByRole('alert')).toContainText('could not reach the server');
  await page.getByRole('button', { name: 'Place order' }).dblclick();
  await expect(heading(page, /^Order /)).toBeVisible();
  const { meta } = await (await page.request.get('/api/v1/orders')).json();
  expect(meta.total).toBe(1);
});

test('offline, outage and expired sessions explain themselves', async ({ page, context }) => {
  await newCustomer(page);
  await fillTicket(page, 'paratha-junction', 'Gobi paratha');
  await pickTime(page, 14);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByRole('alert')).toContainText('You are offline');
  await context.setOffline(false);
  await context.clearCookies();
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByRole('link', { name: 'Sign in to order' })).toBeVisible();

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

test('one customer cannot open another’s order', async ({ page, browser }) => {
  await newCustomer(page);
  await order(page, 'paratha-junction', 'Chole kulche', 16);
  const other = await (await browser.newContext()).newPage();
  await newCustomer(other);
  await other.goto(page.url());
  await expect(heading(other, 'Order not found')).toBeVisible();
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
  await expect(page.getByRole('link', { name: 'My orders' })).toBeVisible();
});
