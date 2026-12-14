import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';
import { dispatchOrbitPointerBurst } from '../drivers/pointerBurst';
import { makeSphereMesh, toBinaryStl } from '../perf/meshFixture';

type CanvasStatsSnapshot = {
  readonly drawCount: number;
  readonly rafDraws: number;
  readonly maxDrawsPerFrame: number;
};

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

test.describe('P1-A rAF frame scheduler (frameScheduler default ON)', () => {
  test.use({ actionTimeout: 15_000 });

  test('coalesces rapid orbit events by default to <= 1 draw per vsync and flushes capture synchronously', async ({
    page,
  }, testInfo) => {
    const assertClean = attachErrorCollector(page);
    const harness = createHarnessClient(page);

    await gotoApp(page, '/?3da-test=1');
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    const mesh = makeSphereMesh(2_000);
    await page.getByTestId('file-open-input').setInputFiles({
      name: 'scheduler-test.stl',
      mimeType: 'model/stl',
      buffer: Buffer.from(toBinaryStl(mesh)),
    });
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    const canvas = page.getByTestId('world-view-canvas');
    await expect(canvas).not.toHaveAttribute('data-solid-count', '0', { timeout: 60_000 });

    // Wait for initial render and reset draw stats before orbiting.
    await page.waitForTimeout(250);
    const camBefore = (await harness.readHarnessState()).camera;

    await canvas.evaluate((el) => {
      (el as HTMLCanvasElement & { renderStats?: { reset: () => void } }).renderStats?.reset();
    });

    // Fire a burst of 30 rapid orbit pointer moves inside a single frame (<16ms) to prove coalescing.
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) throw new Error('world-view-canvas boundingBox missing');
    const cx = Math.round(box.x + box.width / 2);
    const cy = Math.round(box.y + box.height / 2);
    const kind = testInfo.project.name === 'desktop-mouse' ? 'mouse' : 'touch';
    await dispatchOrbitPointerBurst(canvas, { x: cx, y: cy }, kind);

    await page.waitForTimeout(100);
    const camAfter = (await harness.readHarnessState()).camera;
    if (testInfo.project.name === 'desktop-mouse') {
      expect(camAfter.position).not.toEqual(camBefore.position);
    }

    const stats = await canvas.evaluate((el) => {
      const s = (el as HTMLCanvasElement & { renderStats?: CanvasStatsSnapshot }).renderStats;
      return s
        ? { drawCount: s.drawCount, rafDraws: s.rafDraws, maxDrawsPerFrame: s.maxDrawsPerFrame }
        : null;
    });

    expect(stats).not.toBeNull();
    if (!stats) throw new Error('Expected canvas renderStats');
    if (testInfo.project.name === 'desktop-mouse') {
      expect(stats.drawCount).toBeGreaterThan(0);
      expect(stats.maxDrawsPerFrame).toBeLessThanOrEqual(1);
      expect(stats.drawCount).toBeLessThanOrEqual(3);
    } else {
      expect(stats.maxDrawsPerFrame).toBeLessThanOrEqual(1);
    }

    // Synchronous capture flush still draws immediately.
    const beforeFlush = stats.drawCount;
    await canvas.evaluate((el) => {
      el.dispatchEvent(new CustomEvent('3da:prepare-capture'));
    });
    const afterFlush = await canvas.evaluate((el) => {
      return (
        (el as HTMLCanvasElement & { renderStats?: CanvasStatsSnapshot }).renderStats?.drawCount ??
        0
      );
    });
    expect(afterFlush).toBe(beforeFlush + 1);

    assertClean();
  });

  test('allows explicit opt-out via ?flag-frameScheduler=0 without breaking orbit or capture', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop opt-out parity check.');
    const assertClean = attachErrorCollector(page);
    const harness = createHarnessClient(page);

    await gotoApp(page, '/?3da-test=1&flag-frameScheduler=0');
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    const mesh = makeSphereMesh(2_000);
    await page.getByTestId('file-open-input').setInputFiles({
      name: 'scheduler-optout.stl',
      mimeType: 'model/stl',
      buffer: Buffer.from(toBinaryStl(mesh)),
    });
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    const canvas = page.getByTestId('world-view-canvas');
    await expect(canvas).not.toHaveAttribute('data-solid-count', '0', { timeout: 60_000 });

    await page.waitForTimeout(200);
    await canvas.evaluate((el) => {
      (el as HTMLCanvasElement & { renderStats?: { reset: () => void } }).renderStats?.reset();
    });

    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) throw new Error('world-view-canvas boundingBox missing');
    const cx = Math.round(box.x + box.width / 2);
    const cy = Math.round(box.y + box.height / 2);
    const camBefore = (await harness.readHarnessState()).camera;
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'middle' });
    for (let i = 1; i <= 5; i += 1) {
      await page.mouse.move(cx + i * 8, cy + i * 4);
      await page.waitForTimeout(20);
    }
    await page.mouse.up({ button: 'middle' });
    await page.waitForTimeout(50);

    const camAfter = (await harness.readHarnessState()).camera;
    expect(camAfter.position).not.toEqual(camBefore.position);

    const stats = await canvas.evaluate((el) => {
      const s = (el as HTMLCanvasElement & { renderStats?: CanvasStatsSnapshot }).renderStats;
      return s
        ? { drawCount: s.drawCount, rafDraws: s.rafDraws, maxDrawsPerFrame: s.maxDrawsPerFrame }
        : null;
    });
    expect(stats).not.toBeNull();
    expect(stats?.rafDraws).toBe(0);
    expect(stats?.drawCount).toBeGreaterThanOrEqual(3);

    assertClean();
  });
});
