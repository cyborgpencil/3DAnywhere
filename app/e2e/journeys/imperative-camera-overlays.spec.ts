import { expect, test, type Page } from '@playwright/test';
import { settledCamera } from '../drivers/cameraFrames';
import {
  createHarnessClient,
  createInputDriver,
  gotoApp,
  resolveAppEntryPath,
  type HarnessClient,
  type InputDriver,
} from '../drivers';
import { resolveCanvasPoint } from '../drivers/types';

const KERNEL_WAIT_MS = 480_000;

type CameraStatsSnapshot = {
  readonly active: boolean;
  readonly appRenderCount: number;
  readonly framePasses: number;
  readonly worldNotifies: number;
  readonly overlayNotifies: number;
};

type CanvasRenderStatsSnapshot = {
  readonly drawCount: number;
  readonly maxDrawsPerFrame: number;
  readonly imperativeCameraPasses: number;
  readonly imperativeCameraActive: boolean;
};

function defaultEntryPath(): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  params.delete('flag-imperativeCameraOverlays');
  return `${pathname || '/'}?${params.toString()}`;
}

function flagDisabledEntryPath(): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  params.set('flag-imperativeCameraOverlays', '0');
  return `${pathname || '/'}?${params.toString()}`;
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function readCameraStats(page: Page): Promise<CameraStatsSnapshot> {
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('3da:sync-imperative-stats'));
  });
  const raw = await page.getByTestId('test-imperative-camera-stats').textContent();
  return JSON.parse(raw ?? '{}') as CameraStatsSnapshot;
}

async function readCanvasRenderStats(page: Page): Promise<CanvasRenderStatsSnapshot> {
  return page.getByTestId('world-view-canvas').evaluate((el) => {
    const canvas = el as HTMLCanvasElement & { renderStats?: CanvasRenderStatsSnapshot };
    if (!canvas.renderStats) {
      throw new Error('world-view-canvas renderStats missing');
    }
    return {
      drawCount: canvas.renderStats.drawCount,
      maxDrawsPerFrame: canvas.renderStats.maxDrawsPerFrame,
      imperativeCameraPasses: canvas.renderStats.imperativeCameraPasses,
      imperativeCameraActive: canvas.renderStats.imperativeCameraActive,
    };
  });
}

async function createSketchRectWithDim(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();

  await page.getByTestId('rail-tool-dimensions.dimension').click();
  await driver.tap({ dx: 60, dy: 0 });
  await page.getByTestId('tool-popup-apply').click();

  await expect
    .poll(async () => page.locator('[data-testid^="dim-label-"]').count(), { timeout: 10_000 })
    .toBeGreaterThan(0);
  await harness.deactivateTool('discard');
}

async function readGizmoScreenCoords(page: Page) {
  const layer = page.getByTestId('move-gizmo-layer');
  await expect(layer).toBeVisible();
  const box = await layer.boundingBox();
  if (!box) throw new Error('move-gizmo-layer bounding box missing');
  return {
    box,
    ox: Number(await layer.getAttribute('data-center-x')),
    oy: Number(await layer.getAttribute('data-center-y')),
    tx: Number(await layer.getAttribute('data-x-tip-x')),
    ty: Number(await layer.getAttribute('data-x-tip-y')),
  };
}

async function cubeCenterOffset(page: Page): Promise<{ dx: number; dy: number }> {
  const canvas = await page.getByTestId('app-canvas').boundingBox();
  const cube = await page.getByTestId('view-cube').boundingBox();
  if (!canvas || !cube) throw new Error('missing app-canvas or view-cube');
  return {
    dx: Math.round(cube.x + cube.width / 2 - (canvas.x + canvas.width / 2)),
    dy: Math.round(cube.y + cube.height / 2 - (canvas.y + canvas.height / 2)),
  };
}

test.describe('P3-A imperative camera and overlays journey', () => {
  test('default-ON imperative camera updates world & overlays with 0 App re-renders during continuous moves', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'inner-screen-pen',
      'Covered on desktop-mouse and inner-screen-touch.',
    );
    test.setTimeout(300_000);
    await gotoApp(page, defaultEntryPath());
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      // 1. Sketch mode: dimensioned rectangle + pan & wheel zoom with zero App re-renders.
      await createSketchRectWithDim(page, driver, harness);
      const dimLabel = page.locator('[data-testid^="dim-label-"]').first();
      const dimBox0 = await dimLabel.boundingBox();
      if (!dimBox0) throw new Error('dim-label missing boundingBox');

      const sketchStats0 = await readCameraStats(page);
      expect(sketchStats0.active).toBe(true);

      await driver.viewPan({ dx: -160, dy: 120 }, { dx: 65, dy: 40 }, 8);
      await driver.viewZoom({ dx: -160, dy: 120 }, true);
      await settledCamera(() => harness.readHarnessState());

      const sketchStats1 = await readCameraStats(page);
      expect(sketchStats1.appRenderCount - sketchStats0.appRenderCount).toBe(0);
      expect(sketchStats1.framePasses - sketchStats0.framePasses).toBeGreaterThan(0);

      const dimBox1 = await dimLabel.boundingBox();
      if (!dimBox1) throw new Error('dim-label missing boundingBox after pan/zoom');
      expect(Math.abs(dimBox1.x - dimBox0.x) + Math.abs(dimBox1.y - dimBox0.y)).toBeGreaterThan(8);

      // 2. Switch to Part, extrude solid, and verify continuous 3D orbit/pan/zoom + post-orbit pick.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
        timeout: 60_000,
      });
      await page.keyboard.press('f');
      await settledCamera(() => harness.readHarnessState());
      await expect(page.getByTestId('status-pill')).not.toContainText('Extrude applied', {
        timeout: 6_000,
      });
      if (driver.kind === 'touch') {
        await driver.tap({ dx: -200, dy: -300 });
      } else {
        await driver.hover({ dx: 0, dy: -200 });
      }

      const partStats0 = await readCameraStats(page);
      const render0 = await readCanvasRenderStats(page);
      const rot0 = await page.getByTestId('view-cube').getAttribute('data-rotation-key');

      if (driver.kind === 'touch') {
        const cubeStart = await cubeCenterOffset(page);
        await driver.drag(cubeStart, { dx: cubeStart.dx - 45, dy: cubeStart.dy + 15 }, 8);
      } else {
        await driver.viewOrbit({ dx: 0, dy: -200 }, { dx: 70, dy: 30 }, 10);
      }
      await driver.viewZoom(
        driver.kind === 'touch' ? { dx: -200, dy: -300 } : { dx: 0, dy: -200 },
        true,
      );
      await settledCamera(() => harness.readHarnessState());

      const partStats1 = await readCameraStats(page);
      const render1 = await readCanvasRenderStats(page);
      const rot1 = await page.getByTestId('view-cube').getAttribute('data-rotation-key');

      expect(partStats1.appRenderCount - partStats0.appRenderCount).toBe(0);
      expect(partStats1.framePasses - partStats0.framePasses).toBeGreaterThan(0);
      expect(partStats1.worldNotifies - partStats0.worldNotifies).toBeGreaterThan(0);
      expect(render1.imperativeCameraActive).toBe(true);
      expect(render1.imperativeCameraPasses).toBeGreaterThan(render0.imperativeCameraPasses);
      expect(render1.drawCount).toBeGreaterThan(render0.drawCount);
      expect(render1.maxDrawsPerFrame).toBeLessThanOrEqual(1);
      expect(rot1).not.toBe(rot0);

      // Post-orbit tap picks the solid cleanly using live camera state.
      await driver.tap({ dx: 0, dy: 0 });
      await expect(page.getByTestId('rail-move')).toBeEnabled();

      // 3. Move gizmo open + orbit/pan updates anchors imperatively with 0 App re-renders, and dragging moves solid.
      if (driver.kind === 'touch') {
        await page.getByTestId('rail-move').tap();
      } else {
        await page.getByTestId('rail-move').click();
      }
      await expect(page.getByTestId('move-panel')).toBeVisible();
      const gizmo0 = await readGizmoScreenCoords(page);
      if (driver.kind === 'mouse') {
        await driver.hover({ dx: 0, dy: -200 });
      }
      const moveStats0 = await readCameraStats(page);

      await driver.viewPan(
        driver.kind === 'touch' ? { dx: 60, dy: 0 } : { dx: 0, dy: -200 },
        driver.kind === 'touch' ? { dx: 200, dy: 90 } : { dx: 120, dy: 40 },
        8,
      );
      await settledCamera(() => harness.readHarnessState());

      const moveStats1 = await readCameraStats(page);
      expect(moveStats1.appRenderCount - moveStats0.appRenderCount).toBe(0);
      expect(moveStats1.framePasses - moveStats0.framePasses).toBeGreaterThan(0);

      const gizmo1 = await readGizmoScreenCoords(page);
      expect(Math.hypot(gizmo1.ox - gizmo0.ox, gizmo1.oy - gizmo0.oy)).toBeGreaterThan(10);
      expect(Math.hypot(gizmo1.tx - gizmo0.tx, gizmo1.ty - gizmo0.ty)).toBeGreaterThan(10);

      // Drag the X handle using the updated imperative coordinates and verify Move applies cleanly.
      const dirLen = Math.max(1, Math.hypot(gizmo1.tx - gizmo1.ox, gizmo1.ty - gizmo1.oy));
      const ux = (gizmo1.tx - gizmo1.ox) / dirLen;
      const uy = (gizmo1.ty - gizmo1.oy) / dirLen;
      const canvasOrigin = await resolveCanvasPoint(page, { dx: 0, dy: 0 });
      const handleAbsX = gizmo1.box.x + gizmo1.ox + (gizmo1.tx - gizmo1.ox) * 0.72;
      const handleAbsY = gizmo1.box.y + gizmo1.oy + (gizmo1.ty - gizmo1.oy) * 0.72;
      await driver.drag(
        { dx: handleAbsX - canvasOrigin.x, dy: handleAbsY - canvasOrigin.y },
        {
          dx: handleAbsX + ux * 55 - canvasOrigin.x,
          dy: handleAbsY + uy * 55 - canvasOrigin.y,
        },
        6,
      );
      await expect(page.getByTestId('move-apply')).toBeEnabled();
      await page.getByTestId('move-apply').click();
      await expect(page.getByTestId('move-panel')).toHaveCount(0);

      // 4. Discrete toggles (Ortho/Persp & ViewCube TOP) update StatusPill & view-cube-card immediately.
      await page.getByTestId('view-cube-ortho').click();
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-projection', 'ortho');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /Ortho/i);

      await page.getByTestId('view-cube-persp').click();
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-projection', 'persp');

      await page.getByTestId('view-cube-face-top').click();
      await settledCamera(() => harness.readHarnessState());
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /Top/i);
    } finally {
      await driver.dispose();
    }
  });

  test('disables imperative camera host via ?flag-imperativeCameraOverlays=0 kill-switch', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'inner-screen-pen',
      'Covered on desktop-mouse and inner-screen-touch.',
    );
    await gotoApp(page, flagDisabledEntryPath());
    await expect.poll(async () => (await readCameraStats(page)).active).toBe(false);
  });
});
