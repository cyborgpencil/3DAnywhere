// Deterministic viewport visual regression config (P2-D): fixed 1x DPR, fixed camera, antialias off.
// Separate from playwright.config.ts so report-only pixel comparisons never block normal ships.
import { env } from 'node:process';
import { defineConfig } from '@playwright/test';

const liveUrl = env.PLAYWRIGHT_LIVE_URL;
const liveOrigin = liveUrl ? new URL(liveUrl).origin : undefined;

const DETERMINISTIC_CHROMIUM_ARGS = [
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--disable-gpu-vsync',
  '--force-color-profile=srgb',
];

export default defineConfig({
  testDir: './e2e/visual',
  testMatch: '**/*.visual.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: liveOrigin ?? 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    launchOptions: { args: DETERMINISTIC_CHROMIUM_ARGS },
  },
  ...(liveOrigin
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
      name: 'desktop-visual',
      use: {
        browserName: 'chromium',
        viewport: { width: 1280, height: 720 },
        deviceScaleFactor: 1,
        hasTouch: false,
      },
    },
    {
      name: 'inner-screen-visual',
      use: {
        browserName: 'chromium',
        viewport: { width: 752, height: 835 },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
