import { defineConfig } from '@playwright/test';

// As for the PC tests: GitHub's machines are slower than a developer's Mac.
const isCi = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e',
  globalSetup: '../e2e/global-setup.ts',
  outputDir: '../test-results/relay',
  timeout: 240_000,
  expect: { timeout: isCi ? 15_000 : 10_000 },
  fullyParallel: true,
  workers: isCi ? 2 : 4,
  reporter: [['list']],
  use: { trace: 'off' },
});
