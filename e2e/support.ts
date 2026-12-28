import { expect, type Locator, type Page } from '@playwright/test';

export const PASSWORD = 'e2e-only-password';
export const ORIGIN = 'http://localhost:4100';
export const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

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

/** Signs in through the API, for tests that are not about the sign-in form. */
export async function signIn(page: Page, who: 'customer' | 'owner' | 'admin') {
  const res = await page.request.post('/api/v1/auth/login', {
    headers: { Origin: ORIGIN },
    data: { email: `${who}@demo.example`, password: PASSWORD },
  });
  expect(res.status()).toBe(200);
}
export async function newCustomer(page: Page, name = 'Test Person') {
  const email = `${unique()}@example.com`;
  const res = await page.request.post('/api/v1/auth/register', {
    headers: { Origin: ORIGIN },
    data: { name, email, phone: '9876543210', password: PASSWORD },
  });
  expect(res.status()).toBe(201);
  return email;
}

/** Browsers ignore clicks while one page turns into the next, about a third of a second. */
export const arrived = (page: Page) =>
  page.waitForFunction(
    () => !document.getAnimations().some((a) => (a.effect as KeyframeEffect | null)?.pseudoElement?.startsWith('::view-transition')),
  );

/** Picks an evening time tomorrow, so tests pass at any hour of the day. */
export async function pickTime(scope: Page | Locator, index = 0) {
  await scope.getByRole('radio', { name: 'Tomorrow' }).check({ force: true });
  await scope.getByRole('radio', { name: 'Evening' }).check({ force: true });
  await scope.locator('.slots input').nth(index).check({ force: true });
}
/** Chooses a time and one dish on a restaurant's page, then opens the review page. */
export async function plan(page: Page, slug: string, dish: string, index?: number) {
  await page.goto(`/r/${slug}`);
  await pickTime(page, index);
  await page.getByRole('button', { name: `Add ${dish}`, exact: true }).click();
  await page.getByRole('link', { name: 'Review booking' }).click();
  await expect(heading(page, 'Review your booking')).toBeVisible();
}
export const bookButton = (page: Page) => page.getByRole('button', { name: 'Book table and food' });
export async function bookTable(page: Page, slug: string, dish: string, index?: number) {
  await plan(page, slug, dish, index);
  await bookButton(page).click();
  const number = page.getByText(/^Booking [A-Z0-9]{3}-[A-Z0-9]{3}$/);
  await expect(number).toBeVisible();
  return (await number.textContent())!.replace('Booking ', '');
}
/** Opens the owner's dashboard for one of the demo restaurants. */
export async function openDashboard(page: Page, restaurant: string) {
  await signIn(page, 'owner');
  await page.goto('/manage');
  await page.getByLabel('Restaurant', { exact: true }).selectOption({ label: restaurant });
  await expect(heading(page, restaurant)).toBeVisible();
}

/** Reads from the API as the person signed in on this page, failing loudly on an error reply. */
export async function read<T>(page: Page, path: string): Promise<T> {
  const res = await page.request.get(`/api/v1${path}`);
  expect(res.status(), `${path}: ${await res.text()}`).toBe(200);
  return ((await res.json()) as { data: T }).data;
}
