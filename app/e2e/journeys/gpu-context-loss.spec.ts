import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { env } from 'node:process';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';
import { makeSphereMesh, toBinaryStl } from '../perf/meshFixture';

type GpuRenderStats = {
  readonly drawCount: number;
  readonly pixelRatio: number;
  readonly restingPixelRatio: number;
  readonly qualityMode: 'normal' | 'low';
  readonly antialias: boolean;
  readonly contextLost: boolean;
  readonly lossCount: number;
};

function attachErrorCollector(page: Page): () => void {
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(`pageerror: ${e.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return () => {
    expect(errors).toEqual([]);
  };
}

async function loadPartSphere(page: Page, name: string): Promise<Locator> {
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  const mesh = makeSphereMesh(1_200);
  await page.getByTestId('file-open-input').setInputFiles({
    name,
    mimeType: 'model/stl',
    buffer: Buffer.from(toBinaryStl(mesh)),
  });
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  const canvas = page.getByTestId('world-view-canvas');
  await expect(canvas).not.toHaveAttribute('data-solid-count', '0', { timeout: 60_000 });
  await expect(canvas).toHaveAttribute('data-webgl-context', 'ready');
  return canvas;
}

async function readGpuStats(canvas: Locator): Promise<GpuRenderStats> {
  const stats = await canvas.evaluate((el) => {
    const c = el as HTMLCanvasElement & { renderStats?: GpuRenderStats };
    if (!c.renderStats) return null;
    return {
      drawCount: c.renderStats.drawCount,
      pixelRatio: c.renderStats.pixelRatio,
      restingPixelRatio: c.renderStats.restingPixelRatio,
      qualityMode: c.renderStats.qualityMode,
      antialias: c.renderStats.antialias,
      contextLost: c.renderStats.contextLost,
      lossCount: c.renderStats.lossCount,
    };
  });
  if (!stats) throw new Error('Expected canvas renderStats');
  return stats;
}

async function triggerWebglContextLoss(
  canvas: Locator,
  autoRestoreAfterMs?: number,
): Promise<void> {
  const lost = await canvas.evaluate((el, restoreMs) => {
    const c = el as HTMLCanvasElement;
    const gl = c.getContext('webgl2') ?? c.getContext('webgl');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_lose_context');
    if (!ext) return false;
    ext.loseContext();
    if (typeof restoreMs === 'number') {
      setTimeout(() => {
        try {
          ext.restoreContext();
        } catch {
          // Canvas may already have been remounted by Retry.
        }
      }, restoreMs);
    }
    return true;
  }, autoRestoreAfterMs);
  expect(lost).toBe(true);
}

async function sampleNonBlankCanvasPixels(canvas: Locator): Promise<number> {
  return canvas.evaluate((el) => {
    const c = el as HTMLCanvasElement;
    c.dispatchEvent(new Event('3da:prepare-capture'));
    const gl = c.getContext('webgl2') ?? c.getContext('webgl');
    if (!gl || gl.isContextLost()) return 0;
    const w = Math.max(1, c.width);
    const h = Math.max(1, c.height);
    const buf = new Uint8Array(4);
    let nonZero = 0;
    for (const [nx, ny] of [
      [0.5, 0.5],
      [0.25, 0.25],
      [0.75, 0.75],
    ] as const) {
      gl.readPixels(Math.floor(w * nx), Math.floor(h * ny), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      if ((buf[0] ?? 0) + (buf[1] ?? 0) + (buf[2] ?? 0) > 0) {
        nonZero += 1;
      }
    }
    return nonZero;
  });
}

test.describe('P2-B GPU loss handling', () => {
  test.use({ actionTimeout: 15_000 });

  test('shows lost-graphics notice on WEBGL_lose_context and recovers with Retry', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by mouse & inner touch.');
    const assertClean = attachErrorCollector(page);

    await gotoApp(page, '/?3da-test=1');
    const canvas = await loadPartSphere(page, 'gpu-loss-retry.stl');
    await expect.poll(async () => (await readGpuStats(canvas)).drawCount).toBeGreaterThanOrEqual(1);

    await triggerWebglContextLoss(canvas);

    const notice = page.getByTestId('gpu-context-lost-notice');
    await expect(notice).toBeVisible();
    await expect(notice).toHaveAttribute('data-quality-mode', 'normal');
    await expect(notice).toHaveAttribute('data-loss-count', '1');
    await expect(canvas).toHaveAttribute('data-webgl-context', 'lost');
    await expect(canvas).toHaveAttribute('data-context-loss-count', '1');

    if (testInfo.project.name === 'inner-screen-touch') {
      const box = await notice.boundingBox();
      const retryBox = await page.getByTestId('gpu-context-retry').boundingBox();
      expect(box).not.toBeNull();
      expect(retryBox).not.toBeNull();
      if (box && retryBox) {
        expect(box.x).toBeGreaterThanOrEqual(56);
        expect(box.x + box.width).toBeLessThanOrEqual(356);
        expect(retryBox.width).toBeGreaterThanOrEqual(44);
        expect(retryBox.height).toBeGreaterThanOrEqual(44);
      }
    }

    const shotDir = env.P2B_SCREENSHOT_DIR;
    if (shotDir) {
      if (!existsSync(shotDir)) mkdirSync(shotDir, { recursive: true });
      const shotName =
        testInfo.project.name === 'inner-screen-touch'
          ? 'app-02-inner-lost.png'
          : 'app-01-desktop-lost.png';
      await page.screenshot({ path: join(shotDir, shotName) });
    }

    await page.getByTestId('gpu-context-retry').click();

    await expect(notice).toBeHidden();
    await expect(canvas).toHaveAttribute('data-webgl-context', 'ready');
    await expect(canvas).toHaveAttribute('data-solid-count', '1');
    await expect.poll(async () => (await readGpuStats(canvas)).drawCount).toBeGreaterThanOrEqual(1);
    await expect.poll(() => sampleNonBlankCanvasPixels(canvas)).toBeGreaterThan(0);

    assertClean();
  });

  test('falls back to lower quality (antialias off, 1x DPR) after a repeat context loss', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by mouse & inner touch.');
    const assertClean = attachErrorCollector(page);

    await gotoApp(page, '/?3da-test=1');
    const canvas = await loadPartSphere(page, 'gpu-loss-repeat.stl');

    // First loss auto-restores in normal quality.
    await triggerWebglContextLoss(canvas, 60);
    await expect(canvas).toHaveAttribute('data-context-loss-count', '1');
    await expect(canvas).toHaveAttribute('data-webgl-context', 'ready', { timeout: 10_000 });
    expect((await readGpuStats(canvas)).qualityMode).toBe('normal');

    // Second loss switches to low quality fallback and Retry remounts with antialias off + 1x DPR.
    await triggerWebglContextLoss(canvas);
    const notice = page.getByTestId('gpu-context-lost-notice');
    await expect(notice).toBeVisible();
    await expect(notice).toHaveAttribute('data-quality-mode', 'low');
    await expect(page.getByTestId('gpu-context-quality-badge')).toHaveText('Lower quality');

    await page.getByTestId('gpu-context-retry').click();
    await expect(notice).toBeHidden();
    await expect(canvas).toHaveAttribute('data-webgl-context', 'ready');
    await expect(canvas).toHaveAttribute('data-quality-mode', 'low');

    const lowStats = await readGpuStats(canvas);
    expect(lowStats.qualityMode).toBe('low');
    expect(lowStats.antialias).toBe(false);
    expect(lowStats.pixelRatio).toBeLessThanOrEqual(1);
    expect(lowStats.restingPixelRatio).toBeLessThanOrEqual(1);
    await expect.poll(async () => (await readGpuStats(canvas)).drawCount).toBeGreaterThanOrEqual(1);

    assertClean();
  });

  test('releases the WebGL context when world view is hidden and recreates it when shown', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by mouse & inner touch.');
    const assertClean = attachErrorCollector(page);
    const harness = createHarnessClient(page);

    await gotoApp(page, '/?3da-test=1');
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    // Switching to Perspective enters 3D view and mounts a ready WebGL context.
    await page.getByTestId('view-cube-persp').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
    const canvas = page.getByTestId('world-view-canvas');
    await expect(canvas).toBeVisible();
    await expect(canvas).toHaveAttribute('data-webgl-context', 'ready');

    // Returning to Ortho + Top locks face-on 2D Sketch, hides the world view, and releases WebGL.
    await page.getByTestId('view-cube-ortho').click();
    await page.getByTestId('view-cube-face-top').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
    await expect(canvas).toBeHidden();
    await expect(canvas).toHaveAttribute('data-webgl-context', 'released');
    await expect(canvas).toHaveAttribute('data-context-loss-count', '0');
    await expect(page.getByTestId('gpu-context-lost-notice')).toHaveCount(0);
    const releasedCount = Number(await canvas.getAttribute('data-context-released-count'));
    expect(releasedCount).toBeGreaterThanOrEqual(1);

    // Switching back to 3D view recreates a fresh, healthy WebGL context and redraws.
    await page.getByTestId('view-cube-persp').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
    await expect(canvas).toBeVisible();
    await expect(canvas).toHaveAttribute('data-webgl-context', 'ready');
    await expect.poll(async () => (await readGpuStats(canvas)).drawCount).toBeGreaterThanOrEqual(1);

    assertClean();
  });
});
