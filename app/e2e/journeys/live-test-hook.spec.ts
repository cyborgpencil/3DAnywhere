import { env } from 'node:process';
import { expect, test } from '@playwright/test';
import { createHarnessClient } from '../drivers';

test.describe('URL-flagged live test hook', () => {
  test('mounts read-only window.__3DA_TEST__ with ?3da-test=1 without writing storage', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse test-hook check.');
    await page.goto('/?3da-test=1');
    await expect(page.getByTestId('app-shell')).toBeVisible();
    await page.getByTestId('test-harness-state').waitFor({ state: 'attached', timeout: 30_000 });

    const info = await page.evaluate(() => {
      const hook = window.__3DA_TEST__;
      return {
        defined: hook !== undefined,
        frozen: hook !== undefined && Object.isFrozen(hook),
        enabled: hook?.enabled ?? null,
        flag: hook?.flag ?? null,
        schemaVersion: hook?.readDocument().schemaVersion ?? null,
        hasToolState: hook?.readState().tool !== undefined,
        lsKeys: Object.keys(localStorage),
        ssKeys: Object.keys(sessionStorage),
      };
    });

    expect(info.defined).toBe(true);
    expect(info.frozen).toBe(true);
    expect(info.enabled).toBe(true);
    expect(info.flag).toBe('3da-test');
    expect(info.schemaVersion).toBeGreaterThanOrEqual(1);
    expect(info.hasToolState).toBe(true);
    expect(info.lsKeys.some((key) => key.includes('3da-test'))).toBe(false);
    expect(info.ssKeys.some((key) => key.includes('3da-test'))).toBe(false);

    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    const doc = await harness.readDocument();
    expect(doc.activeSketchId).toBeTruthy();
  });

  test('is completely absent without ?3da-test=1 and lazy-loads only when flagged', async ({
    browser,
    baseURL,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse production hook check.');
    test.skip(
      env.PLAYWRIGHT_PROD_HOOK_CHECK !== '1' && !env.PLAYWRIGHT_LIVE_URL,
      'Runs against production preview (`npm run test:prod-hook`) or live URL (`PLAYWRIGHT_LIVE_URL`).',
    );
    const origin = baseURL ? new URL(baseURL).origin : 'http://127.0.0.1:4175';

    // 1. Without the URL flag: hook chunk is never requested and window.__3DA_TEST__ stays undefined.
    const cleanContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    try {
      const cleanUrls: string[] = [];
      const cleanErrors: string[] = [];
      cleanContext.on('request', (req) => {
        cleanUrls.push(req.url());
      });
      const cleanPage = await cleanContext.newPage();
      cleanPage.on('pageerror', (err) => cleanErrors.push(err.message));
      cleanPage.on('console', (msg) => {
        if (msg.type() === 'error') {
          cleanErrors.push(msg.text());
        }
      });

      await cleanPage.goto(`${origin}/`);
      await expect(cleanPage.getByTestId('app-shell')).toBeVisible();
      await expect
        .poll(
          () =>
            cleanPage.evaluate(async () => {
              if (!('serviceWorker' in navigator)) return 'none';
              const reg = await navigator.serviceWorker.ready;
              return reg.active?.state ?? null;
            }),
          { timeout: 60_000 },
        )
        .toMatch(/^(activated|none)$/);

      await cleanPage.evaluate(() => {
        window.dispatchEvent(new CustomEvent('3da:test-command', { detail: { type: 'reset' } }));
      });
      await cleanPage.waitForTimeout(300);

      expect(await cleanPage.evaluate(() => window.__3DA_TEST__ === undefined)).toBe(true);
      await expect(cleanPage.getByTestId('test-harness-state')).toHaveCount(0);
      await expect(cleanPage.getByTestId('test-document-state')).toHaveCount(0);
      expect(cleanUrls.filter((url) => /testHarness-.*\.js/i.test(url))).toEqual([]);
      expect(cleanErrors).toEqual([]);
    } finally {
      await cleanContext.close();
    }

    // 2. With ?3da-test=1: the separate lazy testHarness chunk loads and mounts read-only state.
    const flaggedContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    try {
      const flaggedUrls: string[] = [];
      const flaggedErrors: string[] = [];
      flaggedContext.on('request', (req) => {
        flaggedUrls.push(req.url());
      });
      const flaggedPage = await flaggedContext.newPage();
      flaggedPage.on('pageerror', (err) => flaggedErrors.push(err.message));
      flaggedPage.on('console', (msg) => {
        if (msg.type() === 'error') {
          flaggedErrors.push(msg.text());
        }
      });

      await flaggedPage.goto(`${origin}/?3da-test=1`);
      await expect(flaggedPage.getByTestId('app-shell')).toBeVisible();
      await flaggedPage
        .getByTestId('test-harness-state')
        .waitFor({ state: 'attached', timeout: 30_000 });

      expect(flaggedUrls.some((url) => /\/assets\/testHarness-[^/]+\.js$/.test(url))).toBe(true);
      const hookState = await flaggedPage.evaluate(() => {
        const hook = window.__3DA_TEST__;
        return {
          defined: hook !== undefined,
          frozen: hook !== undefined && Object.isFrozen(hook),
          enabled: hook?.enabled ?? null,
          flag: hook?.flag ?? null,
          schemaVersion: hook?.readDocument().schemaVersion ?? null,
        };
      });
      expect(hookState).toEqual({
        defined: true,
        frozen: true,
        enabled: true,
        flag: '3da-test',
        schemaVersion: expect.any(Number),
      });
      expect(flaggedErrors).toEqual([]);
    } finally {
      await flaggedContext.close();
    }
  });
});
