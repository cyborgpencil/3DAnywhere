import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

const FOLD_SAFE_RIGHT_PX = 368.5;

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

async function runPocketAndSimulate(
  page: Page,
  url: string,
  testInfo: Parameters<typeof createInputDriver>[1],
): Promise<{ readonly stats: string; readonly backend: string | null }> {
  await gotoApp(page, url);
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -35, dy: 35 });
  await driver.tap({ dx: 35, dy: -35 });
  await page.getByTestId('tool-popup-apply').click();
  await page.keyboard.press('Alt+6');
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');

  await page.getByTestId('rail-cam-ops25d').click();
  await expect(page.getByTestId('cam-25d-panel')).toBeVisible();
  await page.getByTestId('cam-25d-kind-pocket-2d').click();
  await page.getByTestId('cam-25d-generate').click();
  await expect(page.getByTestId('cam-25d-summary')).toBeVisible({ timeout: 25_000 });
  await page.getByTestId('cam-25d-close').click();

  await page.getByTestId('rail-cam-simulate').click();
  await expect(page.getByTestId('cam-sim-panel')).toBeVisible();
  await page.getByTestId('cam-sim-run-btn').click();
  await expect(page.getByTestId('cam-sim-stats')).toContainText('Removed:', { timeout: 25_000 });
  const world = page.getByTestId('world-view-canvas');
  await expect(world).toHaveAttribute('data-cam-sim-mesh', 'true');
  const stats = (await page.getByTestId('cam-sim-stats').textContent()) ?? '';
  const backend = await world.getAttribute('data-cam-sim-backend');
  return { stats: stats.trim(), backend };
}

test.describe('C37 GPU heightfield simulation worker & main-thread fallback parity', () => {
  test.use({ actionTimeout: 15_000 });

  test('runs WebGL2 OffscreenCanvas worker simulation and scrub cleanly', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'desktop-mouse') {
      test.skip(true, 'WebGL2 worker suite runs on desktop-mouse project');
    }
    test.setTimeout(120_000);
    const assertClean = attachErrorCollector(page);

    const gpuRun = await runPocketAndSimulate(page, '/?3da-test=1', testInfo);
    expect(gpuRun.backend).toBe('webgl2-worker');
    expect(gpuRun.stats).toContain('Removed:');

    // Verify retained scrub updates work cleanly without console/page errors.
    await page.getByTestId('cam-sim-scrub').fill('50');
    await page.getByTestId('cam-sim-scrub').dispatchEvent('change');
    await expect(page.getByTestId('cam-sim-stats')).toContainText('Steps:', { timeout: 25_000 });

    assertClean();
  });

  test('slows playback with speed presets and keeps a full play at least 10 s at 0.1x', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'desktop-mouse') {
      test.skip(true, 'Speed control journey runs on desktop-mouse project');
    }
    test.setTimeout(120_000);
    const assertClean = attachErrorCollector(page);
    await runPocketAndSimulate(page, '/?3da-test=1', testInfo);

    await page.getByTestId('cam-sim-speed-0.1').click();
    await expect(page.getByTestId('cam-sim-speed-0.1')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('cam-sim-speed-hint')).toContainText('about 50 s');
    await page.getByTestId('cam-sim-speed-slider').fill('0');
    await expect(page.getByTestId('cam-sim-speed-hint')).toContainText('0.05x');
    await page.getByTestId('cam-sim-speed-0.1').click();

    await page.getByTestId('cam-sim-play').click();
    await expect(page.getByTestId('cam-sim-play')).toHaveText('Pause');
    await page.waitForTimeout(3000);
    const pctText = (await page.getByTestId('cam-sim-panel').textContent()) ?? '';
    const match = /Progress \((\d+)%\)/.exec(pctText);
    expect(match).not.toBeNull();
    const pct = Number(match?.[1] ?? '100');
    // 3 s at 0.1x covers about 6 percent of a 5 s reference play; never near the end.
    expect(pct).toBeLessThan(25);
    await testInfo.attach('cam-sim-speed-desktop', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
    await page.getByTestId('cam-sim-play').click();
    await expect(page.getByTestId('cam-sim-play')).toHaveText('Play');

    // The speed is remembered for the browser session.
    const remembered = await page.evaluate(() => sessionStorage.getItem('3da.cam.simSpeed'));
    expect(remembered).toBe('0.1');
    assertClean();
  });

  test('falls back cleanly when OffscreenCanvas is unavailable by default', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'desktop-mouse') {
      test.skip(true, 'OffscreenCanvas fallback suite runs on desktop-mouse project');
    }
    test.setTimeout(90_000);
    const assertClean = attachErrorCollector(page);
    await page.addInitScript(() => {
      Object.defineProperty(globalThis, 'OffscreenCanvas', {
        value: undefined,
        configurable: true,
      });
    });

    const fallbackRun = await runPocketAndSimulate(page, '/?3da-test=1', testInfo);
    expect(fallbackRun.backend).toBe('main-thread-fallback');
    expect(fallbackRun.stats).toContain('Removed:');
    assertClean();
  });

  test('runs default CAM simulation cleanly and crease-safe on inner screen', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'inner-screen-touch') {
      test.skip(true, 'Inner-screen simulation check runs on inner-screen-touch project');
    }
    test.setTimeout(120_000);
    const assertClean = attachErrorCollector(page);

    const simRun = await runPocketAndSimulate(page, '/?3da-test=1', testInfo);
    expect(['webgl2-worker', 'main-thread-fallback']).toContain(simRun.backend);
    expect(simRun.stats).toContain('Removed:');

    const panelBox = await page.getByTestId('cam-sim-panel').boundingBox();
    expect(panelBox).not.toBeNull();
    if (panelBox) {
      expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(FOLD_SAFE_RIGHT_PX);
    }
    const runBtnBox = await page.getByTestId('cam-sim-run-btn').boundingBox();
    expect(runBtnBox).not.toBeNull();
    if (runBtnBox) {
      expect(runBtnBox.height).toBeGreaterThanOrEqual(44);
    }
    assertClean();
  });
});
