import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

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
