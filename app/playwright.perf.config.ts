// Perf harness (ARCHITECTURE.md section 19, step 1): a one-worker, desktop-only Playwright run for
// the frame-time probe. Separate from playwright.config.ts so parallel journeys do not disturb the
// numbers. Run with `npm run perf:frame`. Numbers are recorded in perf-results/, not enforced.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e/perf',
  testMatch: '**/*.perf.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4173' },
  webServer: {
    command: 'npm run build:test && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
  projects: [
    {
      name: 'desktop-mouse',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 720 }, hasTouch: false },
    },
  ],
});
