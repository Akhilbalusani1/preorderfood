import { defineConfig } from '@playwright/test';

/** Runs the production build against its own throwaway database, never the demo one. */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // Each worker is a full browser. More than three can exhaust the memory of a 16 GB laptop, which makes every test slower.
  workers: 3,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4100',
    // Uses the installed Chrome. Set PW_CHANNEL=chromium after `npx playwright install chromium` to use the bundled one.
    channel: process.env.PW_CHANNEL ?? 'chrome',
    trace: 'retain-on-failure',
    locale: 'en-IN',
    actionTimeout: 7_000,
  },
  webServer: { command: 'npx tsx e2e/server.ts', url: 'http://localhost:4100/api/health/ready', timeout: 60_000, reuseExistingServer: false },
});
