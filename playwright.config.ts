import { defineConfig } from '@playwright/test';
import type { Options } from './e2e/fixtures';

export default defineConfig<Options>({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  workers: 3,
  reporter: [['list']],
  use: { trace: 'retain-on-failure' },
  projects: [
    { name: 'chrome-android', use: { browserName: 'chromium', phone: 'Pixel 7' } },
    { name: 'safari-iphone', use: { browserName: 'webkit', phone: 'iPhone 13' } },
  ],
});
