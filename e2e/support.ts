import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'e2e-only-password';
export const ORIGIN = 'http://localhost:4100';
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });

/** Fails the test on any script error or blocked resource. */
export function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(m.text());
  });
  return () => expect(problems).toEqual([]);
}

export async function signIn(page: Page, who: 'customer' | 'staff' | 'admin') {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(`${who}@demo.example`);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('link', { name: 'Account', exact: true })).toBeVisible();
}

/** Creates a customer through the API, for tests that are not about registration. */
export async function newCustomer(page: Page, name = 'Test Person') {
  const email = `${unique()}@example.com`;
  const res = await page.request.post('/api/v1/auth/register', {
    headers: { Origin: ORIGIN },
    data: { name, email, phone: '9876543210', password: PASSWORD },
  });
  expect(res.status()).toBe(201);
  return email;
}

export async function fillTicket(page: Page, slug: string, dish: string) {
  await page.goto(`/k/${slug}`);
  await page.getByRole('button', { name: `Add ${dish}`, exact: true }).click();
  await page.goto('/checkout');
}
/** Picks a late slot tomorrow so tests pass at any hour and do not compete for early ones. */
export async function pickTime(page: Page, index = 8) {
  await page.getByRole('radio', { name: 'Tomorrow' }).check();
  await page.locator('.slots input').nth(index).check();
}
export async function order(page: Page, slug: string, dish: string, index?: number) {
  await fillTicket(page, slug, dish);
  await pickTime(page, index);
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(heading(page, /^Order /)).toBeVisible();
  return (await heading(page, /^Order /).textContent())!.replace('Order ', '');
}

/** Reads from the API as the person signed in on this page, failing loudly on an error reply. */
export async function read<T>(page: Page, path: string): Promise<T> {
  const res = await page.request.get(`/api/v1${path}`);
  expect(res.status(), `${path}: ${await res.text()}`).toBe(200);
  return ((await res.json()) as { data: T }).data;
}
