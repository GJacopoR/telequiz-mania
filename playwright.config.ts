import { defineConfig } from '@playwright/test';
import type { Options } from './e2e/fixtures';

// GitHub's macOS runners are slower than a developer's Mac: fewer browsers at once, and more time.
const isCi = Boolean(process.env.CI);

export default defineConfig<Options>({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  timeout: isCi ? 90_000 : 45_000,
  expect: { timeout: isCi ? 15_000 : 8_000 },
  fullyParallel: true,
  workers: isCi ? 2 : 3,
  reporter: [['list']],
  use: { trace: 'retain-on-failure' },
  projects: [
    { name: 'chrome-android', use: { browserName: 'chromium', phone: 'Pixel 7' } },
    { name: 'safari-iphone', use: { browserName: 'webkit', phone: 'iPhone 13' } },
  ],
});
