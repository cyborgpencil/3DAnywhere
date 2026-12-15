import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';
import { makeSphereMesh, toBinaryStl } from '../perf/meshFixture';

type RenderBackendStats = {
  readonly drawCount: number;
  readonly backend: 'webgl2' | 'webgpu';
  readonly requestedBackend: 'webgl2' | 'webgpu';
  readonly backendFallbackReason: string | null;
  readonly backendFallbackCount: number;
  readonly webgpuAvailable: boolean;
  readonly offscreenCanvasAvailable: boolean;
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
  const mesh = makeSphereMesh(600);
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

async function readBackendStats(canvas: Locator): Promise<RenderBackendStats> {
  const stats = await canvas.evaluate((el) => {
    const c = el as HTMLCanvasElement & { renderStats?: RenderBackendStats };
    if (!c.renderStats) return null;
    return {
      drawCount: c.renderStats.drawCount,
      backend: c.renderStats.backend,
      requestedBackend: c.renderStats.requestedBackend,
      backendFallbackReason: c.renderStats.backendFallbackReason,
      backendFallbackCount: c.renderStats.backendFallbackCount,
      webgpuAvailable: c.renderStats.webgpuAvailable,
      offscreenCanvasAvailable: c.renderStats.offscreenCanvasAvailable,
    };
  });
  if (!stats) throw new Error('Expected canvas renderStats');
  return stats;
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

test.describe('P3-C render backend seam & WebGL2 fallback', () => {
  test.use({ actionTimeout: 15_000 });

  test('supports opt-out when renderBackend flag is disabled', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by mouse & inner touch.');
    const assertClean = attachErrorCollector(page);

    await gotoApp(page, '/?3da-test=1&flag-renderBackend=0&renderBackend=webgpu');
    const canvas = await loadPartSphere(page, 'render-backend-optout.stl');
    await expect(canvas).toHaveAttribute('data-render-backend', 'webgl2');
    const stats = await readBackendStats(canvas);
    expect(stats.backend).toBe('webgl2');
    expect(stats.requestedBackend).toBe('webgl2');
    expect(stats.backendFallbackCount).toBe(0);
    expect(await sampleNonBlankCanvasPixels(canvas)).toBeGreaterThan(0);

    assertClean();
  });

  test('falls back cleanly to webgl2 when webgpu is requested by default and survives mid-session fallback remount', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by mouse & inner touch.');
    const assertClean = attachErrorCollector(page);

    await gotoApp(page, '/?3da-test=1&renderBackend=webgpu');
    const canvas = await loadPartSphere(page, 'render-backend-fallback.stl');
    await expect(canvas).toHaveAttribute('data-render-backend', 'webgl2');
    await expect
      .poll(async () => (await readBackendStats(canvas)).drawCount)
      .toBeGreaterThanOrEqual(1);

    const before = await readBackendStats(canvas);
    expect(before.backend).toBe('webgl2');
    expect(before.requestedBackend).toBe('webgpu');
    expect(before.backendFallbackReason).toMatch(/^webgpu-/);
    expect(before.backendFallbackCount).toBe(1);
    expect(typeof before.offscreenCanvasAvailable).toBe('boolean');
    expect(await sampleNonBlankCanvasPixels(canvas)).toBeGreaterThan(0);

    const triggered = await canvas.evaluate((el) => {
      const c = el as HTMLCanvasElement & {
        renderStats?: { simulateBackendFallback?: (reason?: string) => boolean };
      };
      return c.renderStats?.simulateBackendFallback?.('simulated-device-lost') ?? false;
    });
    expect(triggered).toBe(true);

    // Remount replaces the canvas element cleanly while preserving scene & non-blank WebGL2 output.
    const remountedCanvas = page.getByTestId('world-view-canvas');
    await expect(remountedCanvas).toHaveAttribute('data-webgl-context', 'ready');
    await expect(remountedCanvas).toHaveAttribute('data-render-backend', 'webgl2');
    await expect(remountedCanvas).not.toHaveAttribute('data-solid-count', '0');
    await expect
      .poll(async () => (await readBackendStats(remountedCanvas)).drawCount)
      .toBeGreaterThanOrEqual(1);
    expect(await sampleNonBlankCanvasPixels(remountedCanvas)).toBeGreaterThan(0);

    assertClean();
  });
});
