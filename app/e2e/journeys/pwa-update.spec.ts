import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

const IS_REMOTE_LIVE = Boolean(
  process.env.PLAYWRIGHT_LIVE_URL && /^https:\/\//i.test(process.env.PLAYWRIGHT_LIVE_URL),
);
const VERSION_HASH_RE = IS_REMOTE_LIVE
  ? /v\d+\.\d+\.\d+ \((?:#\d+ · )?[0-9a-z]{7}\)/i
  : /v\d+\.\d+\.\d+ \((?:#\d+ · )?([0-9a-z]{7}|dev)\)/i;
const FOLD_CREASE_X = 376;

async function waitForActivatedPrecache(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const reg = await navigator.serviceWorker.ready;
          return reg.active?.state ?? null;
        }),
      { timeout: 120_000 },
    )
    .toBe('activated');
}

async function listPrecachePaths(page: Page): Promise<readonly string[]> {
  return page.evaluate(async () => {
    const paths: string[] = [];
    for (const name of await caches.keys()) {
      if (!name.includes('precache')) continue;
      const cache = await caches.open(name);
      for (const req of await cache.keys()) {
        paths.push(new URL(req.url).pathname);
      }
    }
    return paths;
  });
}

test.describe('PWA update reliability, build version display, and offline isolation', () => {
  test('shows build commit hash in Settings/About, Fold-safe update prompt, and preserves offline crossOriginIsolated', async ({
    page,
    context,
  }, testInfo) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);

    // 1. Settings -> About displays SemVer + short commit hash
    await page.getByTestId('rail-settings').click();
    const settingsAbout = page.getByTestId('settings-about');
    await expect(settingsAbout).toBeVisible();
    await expect(settingsAbout).toContainText(VERSION_HASH_RE);
    if (IS_REMOTE_LIVE) {
      await expect(settingsAbout).not.toContainText('(dev)');
    }
    await settingsAbout.click();
    const aboutVersion = page.getByTestId('about-version');
    await expect(aboutVersion).toBeVisible();
    await expect(aboutVersion).toContainText(VERSION_HASH_RE);
    if (IS_REMOTE_LIVE) {
      await expect(aboutVersion).not.toContainText('(dev)');
    }
    await page.getByTestId('about-close').click();
    await expect(page.getByTestId('about-dialog')).toHaveCount(0);

    // 2. Update toast shows clear reload prompt and clears the Fold center crease
    await harness.simulateUpdate(true);
    const prompt = page.getByTestId('update-prompt');
    await expect(prompt).toBeVisible();
    await expect(prompt).toContainText('Update available');
    const acceptBtn = page.getByTestId('update-prompt-accept');
    const dismissBtn = page.getByTestId('update-prompt-dismiss');
    await expect(acceptBtn).toHaveText('Save & update');
    await expect(dismissBtn).toHaveText('Later');

    if (testInfo.project.name === 'inner-screen-touch') {
      const promptBox = await prompt.boundingBox();
      const acceptBox = await acceptBtn.boundingBox();
      const dismissBox = await dismissBtn.boundingBox();
      expect(promptBox).not.toBeNull();
      expect(acceptBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(dismissBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      if (promptBox) {
        const clearsFold =
          promptBox.x >= FOLD_CREASE_X || promptBox.x + promptBox.width <= FOLD_CREASE_X;
        expect(clearsFold).toBe(true);
      }
    }

    await dismissBtn.click();
    await expect(prompt).toHaveCount(0);

    // 3. Service worker activates, controls reload, precaches engine, and keeps crossOriginIsolated offline
    await waitForActivatedPrecache(page);
    const cached = await listPrecachePaths(page);
    expect(cached.some((p) => /\/assets\/replicad_single-[^/]+\.wasm$/.test(p))).toBe(true);
    expect(cached.some((p) => /\/assets\/planegcs-[^/]+\.wasm$/.test(p))).toBe(true);
    expect(cached.some((p) => /\/assets\/worker-[^/]+\.js$/.test(p))).toBe(true);

    // One SW-controlled online load populates runtime CacheFirst for lazy `?3da-test=1` harness
    await page.reload();
    await page.getByTestId('test-harness-state').waitFor({ state: 'attached', timeout: 30_000 });
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.getByTestId('app-shell')).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate(() => ({
            controlled: navigator.serviceWorker.controller !== null,
            isolated: crossOriginIsolated,
          })),
        )
        .toEqual({ controlled: true, isolated: true });
    } finally {
      await context.setOffline(false);
    }

    expect(errors).toEqual([]);
  });
});
