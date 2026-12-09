import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  forbidOnly: !!process.env.CI,
  outputDir: '../output/playwright/results',
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: '../output/playwright/report' }],
    ...(process.env.GITHUB_STEP_SUMMARY
      ? [['./e2e/accessibility-reporter.ts'] as const]
      : []),
  ],
  testDir: './e2e',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.A11Y_BASE_URL || 'http://localhost:5173',
    navigationTimeout: 20_000,
    screenshot: 'only-on-failure',
  },
});
