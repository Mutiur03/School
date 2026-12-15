import { defineConfig } from '@playwright/test';

// The stack (DB, API, Expo web build) is started by e2e/support/global-setup.mjs. See e2e/README.md.
export default defineConfig({
  testDir: './e2e/specs',
  globalSetup: './e2e/support/global-setup.mjs',
  workers: 1, // one shared seeded DB; specs create their own rows when they need isolation
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${process.env.E2E_WEB_PORT || 8913}`,
    trace: 'retain-on-failure',
  },
});
