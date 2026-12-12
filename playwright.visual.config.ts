import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

// Local screenshot check for refactors: capture on the base commit with --update-snapshots,
// then run again on the branch. Images are platform-specific, so they stay out of git and CI.
// Set PW_CHROME_PATH to use an installed Chrome instead of Playwright's download.
export default defineConfig({
  testDir: './tests/visual',
  outputDir: './test-results/visual',
  snapshotDir: './test-results/visual-snapshots',
  snapshotPathTemplate: '{snapshotDir}/{arg}{ext}',
  timeout: 60_000,
  expect: { toHaveScreenshot: { maxDiffPixels: 0, animations: 'disabled' } },
  fullyParallel: true,
  workers: base.workers,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    serviceWorkers: 'block',
    launchOptions: process.env.PW_CHROME_PATH
      ? { executablePath: process.env.PW_CHROME_PATH, args: ['--no-sandbox'] }
      : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: base.webServer,
});
