// Chromium only (Chrome is the target).
// Three projects run every journey: desktop mouse, inner-screen touch, inner-screen pen.
// Input drivers (mouse, touch, pen) live in e2e/drivers/ and are chosen per project via `use.inputKind`.
import { env } from 'node:process';
import { defineConfig } from '@playwright/test';

// The inner screen: 2256 x 2504 px = 752 x 835 dp at 3x. Layout viewport in CSS px.
const INNER_SCREEN = { width: 752, height: 835 } as const;
const liveUrl = env.PLAYWRIGHT_LIVE_URL;
const liveBaseUrl = liveUrl
  ? (() => {
      const parsed = new URL(liveUrl);
      return `${parsed.origin}${parsed.pathname}${parsed.search}`;
    })()
  : undefined;
const parsedGlobalTimeoutMs = Number(env.PLAYWRIGHT_GLOBAL_TIMEOUT_MS);
const globalTimeoutMs =
  Number.isFinite(parsedGlobalTimeoutMs) && parsedGlobalTimeoutMs > 0
    ? parsedGlobalTimeoutMs
    : 600_000;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  testIgnore: ['**/perf/**', '**/visual/**'], // perf and viewport visual harnesses have their own configs
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}-{projectName}{ext}',
  timeout: 120_000,
  globalTimeout: globalTimeoutMs,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // CI also annotates the PR with failures and flaky (failed-then-passed) tests.
  reporter: process.env.CI
    ? [['list'], ['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: liveBaseUrl ?? 'http://127.0.0.1:4173',
    // Kept for every failed attempt, including a first attempt that passes on the CI retry.
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  ...(liveBaseUrl
    ? {}
    : {
        webServer: {
          command:
            'npm run build:test && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
          url: 'http://127.0.0.1:4173',
          reuseExistingServer: !process.env.CI,
          timeout: 180_000,
        },
      }),
  projects: [
    {
      name: 'desktop-mouse',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 720 }, hasTouch: false },
      metadata: { inputKind: 'mouse' },
    },
    {
      name: 'inner-screen-touch',
      use: {
        browserName: 'chromium',
        viewport: INNER_SCREEN,
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
      metadata: { inputKind: 'touch' },
    },
    {
      name: 'inner-screen-pen',
      use: {
        browserName: 'chromium',
        viewport: INNER_SCREEN,
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
      metadata: { inputKind: 'pen' }, // pen events are sent through the CDP driver in e2e/drivers/pen.ts
    },
  ],
});
