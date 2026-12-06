import { env } from 'node:process';
import { defineConfig } from '@playwright/test';

const port = Number(env.FRAME_CHECK_PORT ?? 4179);
const customUrl = env.FRAME_CHECK_URL;
const skipBuild = env.FRAME_CHECK_NO_BUILD === '1';

export default defineConfig({
  testDir: '../journeys',
  testMatch: 'frame-check.spec.ts',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  outputDir: '../../frame-check-results/.pw-tmp',
  use: {
    baseURL: customUrl ?? `http://127.0.0.1:${String(port)}`,
    trace: 'off',
    screenshot: 'off',
  },
  ...(customUrl
    ? {}
    : {
        webServer: {
          command: skipBuild
            ? `npm run preview -- --host 127.0.0.1 --port ${String(port)} --strictPort`
            : `npm run build:test && npm run preview -- --host 127.0.0.1 --port ${String(port)} --strictPort`,
          url: `http://127.0.0.1:${String(port)}`,
          reuseExistingServer: false,
          timeout: 180_000,
        },
      }),
  projects: [
    {
      name: 'desktop-mouse',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 720 }, hasTouch: false },
      metadata: { inputKind: 'mouse' },
    },
  ],
});
