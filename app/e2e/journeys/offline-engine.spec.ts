// Offline first launch: one online visit must leave the whole engine (OCCT + planegcs WASM,
// kernel worker, app shell) in the service-worker precache, so modeling works with no network.
// The kernel is NOT started while online, so only the precache (not a warm runtime fetch)
// can make the offline Extrude below succeed.
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const DEPTH_MM = 10;

/** Waits until the service worker has finished installing (precache done) and is active. */
async function waitForPrecache(page: Page): Promise<void> {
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

/** Lists precached URLs, read from the Workbox precache in Cache Storage. */
async function precachedPaths(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const paths: string[] = [];
    for (const name of await caches.keys()) {
      if (!name.includes('precache')) continue;
      const cache = await caches.open(name);
      for (const req of await cache.keys()) paths.push(new URL(req.url).pathname);
    }
    return paths;
  });
}

test('offline after one online visit: the engine loads and Extrude makes a solid', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(600_000);
  await gotoApp(page);
  await waitForPrecache(page);
  // `testHarness-*.js` stays outside SW precache so normal `/` visitors never fetch it;
  // one SW-controlled load populates runtime `CacheFirst` without starting the kernel.
  if (!(await page.evaluate(() => navigator.serviceWorker.controller !== null))) {
    await page.reload();
    await page.getByTestId('test-harness-state').waitFor({ state: 'attached', timeout: 30_000 });
  }
  const cached = await precachedPaths(page);
  // Soft: on failure, keep going so the offline modeling failure is visible too.
  expect.soft(cached.some((p) => /\/assets\/replicad_single-[^/]+\.wasm$/.test(p))).toBe(true);
  expect.soft(cached.some((p) => /\/assets\/planegcs-[^/]+\.wasm$/.test(p))).toBe(true);
  expect.soft(cached.some((p) => /\/assets\/worker-[^/]+\.js$/.test(p))).toBe(true);

  await context.setOffline(true);
  try {
    // Prove the network is really gone for this context.
    const probe = await page.evaluate(async () => {
      try {
        await fetch(`/offline-probe-${String(Date.now())}`, { cache: 'no-store' });
        return 'online';
      } catch {
        return 'offline';
      }
    });
    expect(probe).toBe('offline');

    await page.reload();
    await expect(page.getByTestId('app-shell')).toBeVisible();
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    // Cross-origin isolation (SharedArrayBuffer, ARCHITECTURE.md section 19.5) must survive the
    // service worker serving the shell offline.
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);

    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      const shell = page.getByTestId('app-shell');
      await expect(shell).toHaveAttribute('data-kernel-status', /^(ready|error)$/, {
        timeout: KERNEL_WAIT_MS,
      });
      // On failure, report the status-pill error text (e.g. the WASM fetch failing offline).
      expect(
        await shell.getAttribute('data-kernel-status'),
        await page.getByTestId('status-pill').innerText(),
      ).toBe('ready');

      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 120, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await expect(page.getByTestId('extrude-apply')).toBeEnabled();
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('status-pill')).toContainText('Extrude applied');

      await expect
        .poll(
          async () => {
            const model = (await harness.readHarnessState()).model ?? null;
            const last = model?.status === 'ok' ? model.shapes[model.shapes.length - 1] : null;
            return Math.round(last?.volumeMm3 ?? -1);
          },
          { timeout: 60_000 },
        )
        .toBe(30 * 20 * DEPTH_MM);

      await expect(page.getByTestId('world-view-canvas')).not.toHaveAttribute(
        'data-solid-count',
        '0',
        { timeout: 60_000 },
      );
      await page.waitForTimeout(500);
      const path = testInfo.outputPath('offline-extrude.png');
      await page.screenshot({ path });
      await testInfo.attach('offline-extrude', { path, contentType: 'image/png' });
    } finally {
      await driver.dispose();
    }
  } finally {
    await context.setOffline(false);
  }
});
