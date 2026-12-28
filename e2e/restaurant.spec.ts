import { expect, test } from '@playwright/test';
import {
  arrived,
  bookTable,
  heading,
  newCustomer,
  openDashboard,
  ORIGIN,
  PASSWORD,
  pickTime,
  read,
  signIn,
  unique,
  watchConsole,
} from './support.ts';

test('a visit from booking to table, with chat and a late arrival, all without reloading', async ({ page, browser }) => {
  // Updates arrive every few seconds, and this journey waits for many of them.
  test.setTimeout(60_000);
  const guest = await (await browser.newContext()).newPage();
  await newCustomer(guest, 'Ravi Kumar');
  const noProblems = [watchConsole(page), watchConsole(guest)];
  await openDashboard(page, 'Konkan Lunch Home');
  const number = await bookTable(guest, 'konkan-lunch-home', 'Misal pav');

  const slip = page.getByRole('listitem').filter({ hasText: number });
  await expect(slip).toContainText('Ravi Kumar');
  await expect(page.getByRole('link', { name: /New booking: Ravi Kumar/ })).toBeVisible();
  await slip.getByRole('button', { name: /^Accept/ }).click();
  await expect(guest.getByText(/^On the table in/)).toBeVisible();

  await guest.getByLabel('Message to Konkan Lunch Home').fill('Do you have parking?');
  await guest.getByRole('button', { name: 'Send' }).click();
  await expect(slip.getByText('1 unread')).toBeVisible();
  await slip.getByRole('button', { name: /^Messages/ }).click();
  const chat = page.getByRole('dialog', { name: 'Ravi Kumar' });
  await expect(chat).toContainText('Do you have parking?');
  await chat.getByLabel('Message to Ravi Kumar').fill('Yes, behind the building');
  await chat.getByRole('button', { name: 'Send' }).click();
  await chat.getByRole('button', { name: 'Close' }).click();
  await expect(guest.getByText('Yes, behind the building')).toBeVisible();

  await guest.getByRole('button', { name: 'Running late or change time' }).click();
  await guest.getByRole('radio', { name: /^30 min later/ }).check({ force: true });
  await guest.getByRole('button', { name: /^Ask for \d/ }).click();
  await expect(guest.getByText(/^You asked to arrive/)).toBeVisible();
  const before = await slip.locator('.slip-top strong').textContent();
  await slip.getByRole('button', { name: /^Agree to the new time/ }).click();
  await expect(slip.locator('.slip-top strong')).not.toHaveText(before!);
  await expect(guest.getByText(/^You asked to arrive/)).toHaveCount(0);

  await slip.getByRole('button', { name: /^Start cooking/ }).click();
  await expect(guest.getByText('Your food is being cooked now.')).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Cancel booking' })).toHaveCount(0);
  await slip.getByRole('button', { name: /^Food is ready/ }).click();
  await expect(guest.getByText(/^Everything is ready/)).toBeVisible();
  await slip.getByRole('button', { name: /^Guests seated/ }).click();
  await expect(guest.getByText('Enjoy your meal', { exact: true })).toBeVisible();
  await slip.getByRole('button', { name: /^Finish visit/ }).click();
  await expect(slip).toHaveCount(0);
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByRole('row').filter({ hasText: number })).toContainText('Completed');
  for (const check of noProblems) check();
});

test('declining needs a reason, which the guest sees', async ({ page, browser }) => {
  const guest = await (await browser.newContext()).newPage();
  await newCustomer(guest);
  const number = await bookTable(guest, 'konkan-lunch-home', 'Bangda fry', 4);
  await openDashboard(page, 'Konkan Lunch Home');
  await page
    .getByRole('listitem')
    .filter({ hasText: number })
    .getByRole('button', { name: /^Decline/ })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Decline booking' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(/Reason/).fill('No mackerel tomorrow');
  await dialog.getByRole('button', { name: 'Decline booking' }).click();
  await expect(dialog).toBeHidden();
  await expect(guest.getByText('Reason: No mackerel tomorrow')).toBeVisible();
});

test('a restaurant signs up, is approved, sets itself up, and hides in an emergency', async ({ page, browser }) => {
  test.setTimeout(60_000);
  const name = `Test Canteen ${unique()}`;
  const email = `${unique()}@example.com`;
  const visitor = await (await browser.newContext()).newPage();
  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, 'admin');
  await admin.goto('/admin');

  await page.goto('/join');
  for (const [label, value] of [
    ['Restaurant name', name],
    ['Cuisine', 'Canteen'],
    ['Seats', '4'],
    ['Address', '1 Test Road, Hebbal'],
    ['Area', 'Hebbal'],
    ['Phone for guests', '9876543210'],
    ['Your name', 'Leela Menon'],
    ['Email', email],
    ['Your mobile number', '9876543211'],
    ['Password', PASSWORD],
  ] as const) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByText('We are checking your details')).toBeVisible();

  // Nobody else sees it yet; the admin hears about it at once, on screen and by email.
  await visitor.goto(`/?q=`);
  await visitor.getByRole('searchbox').fill(name);
  await expect(visitor.getByText('No restaurant matches that.')).toBeVisible();
  const request = admin.getByRole('listitem').filter({ hasText: name });
  await expect(request).toContainText('Leela Menon');
  await admin.getByRole('link', { name: 'Emails' }).click();
  await admin.getByText(`New restaurant: ${name}, Hebbal`).click();
  await expect(
    admin
      .locator('.emails li')
      .filter({ hasText: `New restaurant: ${name}` })
      .locator('pre'),
  ).toContainText(email);

  // The admin corrects a detail and accepts.
  await admin.getByRole('link', { name: 'Requests' }).click();
  await admin.getByRole('button', { name: `Edit ${name}` }).click();
  await admin.getByRole('dialog').getByLabel('Cuisine').fill('South Canteen');
  await admin.getByRole('button', { name: 'Save details' }).click();
  await expect(admin.getByRole('dialog')).toBeHidden();
  await admin.getByRole('button', { name: `Accept ${name}` }).click();
  await expect(request).toHaveCount(0);
  const toggle = page.getByRole('switch', { name: 'Visible to customers' });
  await expect(toggle).toBeChecked();

  // The owner adds a dish, changes its price, and takes a holiday.
  await page.getByRole('link', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Add a dish' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Lemon rice');
  await page.getByLabel('Section').fill('Rice');
  await page.getByLabel('Price in rupees').fill('49.50');
  await page.getByRole('button', { name: 'Save dish' }).click();
  await page.getByRole('button', { name: 'Edit Lemon rice' }).click();
  await page.getByLabel('Price in rupees').fill('60');
  await page.getByRole('button', { name: 'Save dish' }).click();
  await expect(page.getByText('₹60')).toBeVisible();
  await page.getByRole('link', { name: 'Timings' }).click();
  const holiday = new Date(Date.now() + 330 * 60_000 + 3 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel('Date').fill(holiday);
  await page.getByLabel('Reason (optional)').fill('Onam');
  await page.getByRole('button', { name: 'Add holiday' }).click();
  await page.getByRole('button', { name: 'Save timings' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();

  await newCustomer(visitor, 'First Guest');
  await visitor.goto('/');
  await visitor.getByRole('searchbox').fill(name);
  await visitor.getByRole('link', { name: new RegExp(name) }).click();
  await expect(heading(visitor, name)).toBeVisible();
  await arrived(visitor);
  await visitor.locator('.days input').nth(3).check({ force: true });
  await expect(visitor.getByText('Closed for a holiday: Onam. Choose another day.')).toBeVisible();
  await pickTime(visitor);
  await visitor.getByRole('button', { name: 'Add Lemon rice' }).click();
  await visitor.getByRole('link', { name: 'Review booking' }).click();
  await visitor.getByRole('button', { name: 'Book table and food' }).click();
  await expect(heading(visitor, name)).toBeVisible();

  // Emergency: off the site immediately, and the guest who already booked is told.
  await page.getByText('Visible to customers').click();
  await page.getByRole('dialog', { name: 'You are hidden now' }).getByLabel('Message to every guest').fill('Burst pipe. Please call us.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Sent to 1 booking.')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(visitor.getByText('Burst pipe. Please call us.')).toBeVisible();
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto('/');
  await stranger.getByRole('searchbox').fill(name);
  await expect(stranger.getByText('No restaurant matches that.')).toBeVisible();

  await admin.getByRole('link', { name: 'Activity' }).click();
  await expect(admin.getByText('restaurant.hide').first()).toBeVisible();
});

test('a declined restaurant learns why and can send itself again', async ({ page, browser }) => {
  const name = `Second Try ${unique()}`;
  const res = await page.request.post('/api/v1/auth/join', {
    headers: { Origin: ORIGIN },
    data: {
      owner: { name: 'Tara Paul', email: `${unique()}@example.com`, phone: '9876543210', password: PASSWORD },
      restaurant: {
        name,
        cuisine: 'Bengali',
        area: 'Ulsoor',
        address: '2 Lake Road, Ulsoor',
        phone: '9876543210',
        seats: 20,
        description: '',
        licence: '',
        photo: '',
      },
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  await page.goto('/manage');
  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, 'admin');
  await admin.goto('/admin');
  await admin.getByRole('button', { name: `Decline ${name}` }).click();
  await admin.getByRole('dialog').getByRole('textbox').fill('The address looks incomplete');
  await admin.getByRole('dialog').getByRole('button', { name: 'Decline', exact: true }).click();
  await expect(page.getByText('Not approved yet')).toBeVisible();
  await expect(page.getByText('The address looks incomplete')).toBeVisible();
  await page.getByRole('button', { name: /again/ }).click();
  await expect(page.getByText('We are checking your details')).toBeVisible();
  await expect(admin.getByRole('button', { name: `Accept ${name}` })).toBeVisible();
});

test('owners see only their own restaurants, and guests none', async ({ page, browser }) => {
  await signIn(page, 'owner');
  const mine = await read<{ slug: string }[]>(page, '/manage');
  expect(mine.map((r) => r.slug)).toEqual(['udaya-tiffin-room', 'konkan-lunch-home']);
  await page.goto('/admin');
  await expect(heading(page, 'Not available')).toBeVisible();
  const guest = await (await browser.newContext()).newPage();
  await newCustomer(guest);
  for (const path of ['/admin', '/manage']) {
    await guest.goto(path);
    await expect(heading(guest, 'Not available')).toBeVisible();
  }
});

test('regression: the current admin tab is marked and readable, also at the short address', async ({ page }) => {
  await signIn(page, 'admin');
  for (const [path, name] of [
    ['/admin', 'Requests'],
    ['/admin/accounts', 'Accounts'],
  ] as const) {
    await page.goto(path);
    const current = page.getByRole('navigation', { name: 'Admin' }).locator('[aria-current="page"]');
    await expect(current).toHaveText(new RegExp(`^${name}`));
    await expect(current.locator('span').first()).toHaveCSS('color', 'rgb(255, 255, 255)');
  }
});
