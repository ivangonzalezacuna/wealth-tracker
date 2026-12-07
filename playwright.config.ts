import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results/playwright',
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // CI shards each browser across jobs; three workers per shard use the runner's four cores.
  workers: process.env.CI ? 3 : undefined,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
    video: 'on-first-retry',
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: {
    // A minified production-mode build plus test-only handles (src/e2e/hooks.ts). Every source
    // module also becomes lazily loadable there, so chunking differs from the real bundle, which
    // the production PDF job covers.
    command: 'corepack yarn build:e2e && corepack yarn preview:e2e',
    url: 'http://127.0.0.1:4173',
    // A dev server on this port lacks the e2e hooks, so reuse is opt-in: PW_REUSE_SERVER=1 with
    // `yarn build:e2e && yarn preview:e2e` running.
    reuseExistingServer: !!process.env.PW_REUSE_SERVER,
    timeout: 120_000,
  },
});
