import { env } from 'node:process';
import { defineConfig } from '@playwright/test';

env.PLAYWRIGHT_PROD_HOOK_CHECK = '1';

export default defineConfig({
  testDir: './e2e/journeys',
  testMatch: 'live-test-hook.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4175',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4175 --strictPort',
    url: 'http://127.0.0.1:4175',
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    {
      name: 'desktop-mouse',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 720 }, hasTouch: false },
      metadata: { inputKind: 'mouse' },
    },
  ],
});
