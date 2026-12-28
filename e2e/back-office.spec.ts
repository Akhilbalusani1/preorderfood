import { expect, test } from '@playwright/test';
import { heading, newCustomer, order, signIn, watchConsole } from './support.ts';

test('the kitchen takes an order from new to handed over', async ({ page, browser }) => {
  const customer = await (await browser.newContext()).newPage();
  await newCustomer(customer, 'Ravi Kumar');
  const number = await order(customer, 'konkan-lunch-home', 'Kaju usli', 10);

  const noProblems = watchConsole(page);
  await signIn(page, 'staff');
  await page.getByLabel('Kitchen', { exact: true }).selectOption({ label: 'Konkan Lunch Home' });
  const slip = page.getByRole('listitem').filter({ hasText: number });
  await expect(slip).toContainText('Ravi Kumar');
  await slip.getByRole('button', { name: /^Accept/ }).click();
  await slip.getByRole('button', { name: /^Start preparing/ }).click();
  await customer.reload();
  await expect(customer.getByText('Your food is being prepared.')).toBeVisible();
  await expect(customer.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
  await slip.getByRole('button', { name: /^Mark ready/ }).click();
  // No reload: the customer's page notices by itself.
  await expect(customer.getByText(/Your food is ready/)).toBeVisible({ timeout: 13_000 });
  await slip.getByRole('button', { name: /^Hand over/ }).click();
  await expect(slip).toHaveCount(0);
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByRole('row').filter({ hasText: number })).toContainText('Collected');
  noProblems();
});

test('declining needs a reason, which the customer sees', async ({ page, browser }) => {
  const customer = await (await browser.newContext()).newPage();
  await newCustomer(customer);
  const number = await order(customer, 'konkan-lunch-home', 'Bangda fry', 14);
  await signIn(page, 'staff');
  await page.getByLabel('Kitchen', { exact: true }).selectOption({ label: 'Konkan Lunch Home' });
  await page.getByRole('button', { name: `Decline order ${number}` }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Decline order' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(/Reason/).fill('No mackerel today');
  await dialog.getByRole('button', { name: 'Decline order' }).click();
  await expect(dialog).toBeHidden();
  await customer.reload();
  await expect(customer.getByText('Reason from the kitchen: No mackerel today')).toBeVisible();
});

test('an admin opens a kitchen, staffs it, runs it and hides it', async ({ page, browser }) => {
  const helper = await (await browser.newContext()).newPage();
  const email = await newCustomer(helper, 'Helper Person');
  const name = `Test Canteen ${Date.now().toString(36)}`;
  await signIn(page, 'admin');
  await expect(heading(page, 'Admin')).toBeVisible();
  await page.getByRole('button', { name: 'Add a kitchen' }).click();
  for (const [label, value] of [
    ['Name', name],
    ['Cuisine', 'Canteen'],
    ['Area', 'Hebbal'],
    ['Address', '1 Test Road, Hebbal'],
    ['Mobile number', '9876543210'],
  ] as const) {
    await page.getByRole('dialog').getByLabel(label).fill(value);
  }
  await page.getByRole('button', { name: 'Save kitchen' }).click();
  await page.getByRole('button', { name: `Staff at ${name}` }).click();
  await page.getByLabel('Add someone by email').fill('nobody@example.com');
  await page.getByRole('button', { name: 'Give access' }).click();
  await expect(page.getByRole('alert')).toContainText('Nobody has registered');
  await page.getByLabel('Add someone by email').fill(email);
  await page.getByRole('button', { name: 'Give access' }).click();
  await expect(page.getByRole('dialog')).toContainText('Helper Person');
  await page.getByRole('button', { name: 'Done' }).click();

  await helper.goto('/kitchen');
  await helper.getByRole('link', { name: 'Menu' }).click();
  await helper.getByRole('button', { name: 'Add a dish' }).click();
  await helper.getByLabel('Name').fill('Lemon rice');
  await helper.getByLabel('Section').fill('Rice');
  await helper.getByLabel('Price in rupees').fill('49.50');
  await helper.getByLabel('Portions left').fill('3');
  await helper.getByRole('button', { name: 'Save dish' }).click();
  await expect(helper.getByText('₹49.50, 3 left')).toBeVisible();
  await helper.getByRole('button', { name: 'Resume orders' }).click();
  await expect(helper.getByText('Taking orders')).toBeVisible();
  await helper.getByRole('link', { name: 'Hours and pace' }).click();
  await helper.getByLabel('Orders per 15 minutes').fill('2');
  await helper.getByRole('checkbox', { name: 'Sunday' }).uncheck();
  await helper.getByRole('button', { name: 'Save settings' }).click();
  await expect(helper.getByText('Saved.')).toBeVisible();

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto('/?q=hebbal');
  await visitor.getByRole('link', { name: new RegExp(name) }).click();
  await visitor.getByRole('button', { name: 'Add Lemon rice' }).click();
  await visitor.getByRole('button', { name: 'One more Lemon rice' }).click();
  await visitor.getByRole('button', { name: 'One more Lemon rice' }).click();
  await expect(visitor.getByRole('button', { name: 'One more Lemon rice' })).toBeDisabled();
  await helper.getByRole('link', { name: 'Menu' }).click();
  await helper.getByRole('checkbox', { name: /On sale: Lemon rice/ }).uncheck();
  await expect(helper.getByRole('checkbox', { name: /On sale: Lemon rice/ })).not.toBeChecked();
  await visitor.reload();
  await expect(visitor.getByText('Sold out')).toBeVisible();

  await page.getByRole('button', { name: `Hide ${name}` }).click();
  await expect(page.getByRole('button', { name: `Show ${name}` })).toBeVisible();
  await visitor.reload();
  await expect(heading(visitor, 'Kitchen not found')).toBeVisible();
  await page.getByRole('link', { name: 'Activity' }).click();
  await expect(page.getByRole('cell', { name: 'Kitchen added' }).first()).toBeVisible();
});

test('customers are turned away from the back office', async ({ page }) => {
  await newCustomer(page);
  for (const path of ['/admin', '/kitchen']) {
    await page.goto(path);
    await expect(heading(page, 'Not available')).toBeVisible();
  }
});
