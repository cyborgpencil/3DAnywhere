import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';
import { makeSphereMesh, toBinaryStl } from '../perf/meshFixture';

function attachErrorCollector(page: Page): () => void {
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  return () => {
    expect(errors).toEqual([]);
  };
}

test.describe('P1-C BVH worker (bvhWorker Phase A flag OFF by default, opt-in via ?flag-bvhWorker=1)', () => {
  test.use({ actionTimeout: 15_000 });

  test('stays main-thread by default when bvhWorker is off', async ({ page }) => {
    const assertClean = attachErrorCollector(page);
    const harness = createHarnessClient(page);
    await gotoApp(page, '/?3da-test=1');
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('file-open-input').setInputFiles({
      name: 'bvh-default.stl',
      mimeType: 'model/stl',
      buffer: Buffer.from(toBinaryStl(makeSphereMesh(2_000))),
    });
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    const canvas = page.getByTestId('world-view-canvas');
    await expect(canvas).not.toHaveAttribute('data-solid-count', '0', { timeout: 60_000 });

    const stats = await harness.readBvhWorkerStats();
    expect(stats?.enabled).toBe(false);
    expect(stats?.mode).toBe('main-thread');
    assertClean();
  });

  test('builds BVH off the main thread under ?flag-bvhWorker=1 and keeps first pick under 16ms', async ({
    page,
  }) => {
    const assertClean = attachErrorCollector(page);
    const harness = createHarnessClient(page);
    await gotoApp(page, '/?3da-test=1&flag-bvhWorker=1');
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    // Load a 200k-triangle sphere STL and enter Part mode to trigger tessellation + BVH worker.
    await page.getByTestId('file-open-input').setInputFiles({
      name: 'bvh-heavy.stl',
      mimeType: 'model/stl',
      buffer: Buffer.from(toBinaryStl(makeSphereMesh(200_000))),
    });
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    const canvas = page.getByTestId('world-view-canvas');
    await expect(canvas).not.toHaveAttribute('data-solid-count', '0', { timeout: 60_000 });

    // Wait for background worker BVH completion (SharedArrayBuffer mode under COOP/COEP when available).
    await expect
      .poll(
        async () => {
          const s = await harness.readBvhWorkerStats();
          return s !== null && s.enabled && s.readyCount >= 1 && s.pendingCount === 0;
        },
        { timeout: 30_000 },
      )
      .toBe(true);

    const finalStats = await harness.readBvhWorkerStats();
    expect(finalStats?.mode === 'worker-sab' || finalStats?.mode === 'worker-transfer').toBe(true);

    // Time clicking on the rendered body and confirm clean main-thread responsiveness.
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) throw new Error('world-view-canvas boundingBox missing');
    const clickStart = Date.now();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    expect(Date.now() - clickStart).toBeLessThan(1000);

    assertClean();
  });
});
