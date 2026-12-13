import { expect, test, type CDPSession, type Page, type TestInfo } from '@playwright/test';
import type { CameraState } from '@3da/core';
import { createHarnessClient, createInputDriver, gotoApp, type InputDriver } from '../drivers';
import { changedFrames, positionDistance, recordCameraFrames } from '../drivers/cameraFrames';

type HarnessClient = ReturnType<typeof createHarnessClient>;
type ScreenPt = { readonly x: number; readonly y: number };

function expectCameraLocked(before: CameraState, after: CameraState): void {
  expect(Math.abs(after.position.x - before.position.x)).toBeLessThan(1e-9);
  expect(Math.abs(after.position.y - before.position.y)).toBeLessThan(1e-9);
  expect(Math.abs(after.position.z - before.position.z)).toBeLessThan(1e-9);
  expect(Math.abs(after.target.x - before.target.x)).toBeLessThan(1e-9);
  expect(Math.abs(after.target.y - before.target.y)).toBeLessThan(1e-9);
  expect(Math.abs(after.target.z - before.target.z)).toBeLessThan(1e-9);
  expect(Math.abs(after.up.x - before.up.x)).toBeLessThan(1e-9);
  expect(Math.abs(after.up.y - before.up.y)).toBeLessThan(1e-9);
  expect(Math.abs(after.up.z - before.up.z)).toBeLessThan(1e-9);
  expect(Math.abs(after.zoom - before.zoom)).toBeLessThan(1e-9);
}

async function dispatchPointerDrag(
  page: Page,
  cdp: CDPSession | null,
  from: ScreenPt,
  to: ScreenPt,
  steps = 6,
  touchId = 21,
): Promise<void> {
  if (!cdp) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps });
    await page.mouse.up();
    return;
  }
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: Math.round(from.x), y: Math.round(from.y), id: touchId }],
  });
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        {
          x: Math.round(from.x + (to.x - from.x) * t),
          y: Math.round(from.y + (to.y - from.y) * t),
          id: touchId,
        },
      ],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function runLockedDragCheck(args: {
  readonly page: Page;
  readonly harness: HarnessClient;
  readonly cdp: CDPSession | null;
  readonly from: ScreenPt;
  readonly to: ScreenPt;
  readonly touchId: number;
}): Promise<void> {
  const { page, harness, cdp, from, to, touchId } = args;
  const before = (await harness.readHarnessState()).camera;
  const frames = await recordCameraFrames(
    page,
    async () => {
      await dispatchPointerDrag(page, cdp, from, to, 8, touchId);
    },
    180,
  );
  const after = (await harness.readHarnessState()).camera;
  expect(changedFrames(frames)).toEqual([]);
  expectCameraLocked(before, after);
}

async function readAnchor(
  layer: ReturnType<Page['getByTestId']>,
  layerBox: { readonly x: number; readonly y: number },
  prefix: string,
): Promise<ScreenPt> {
  const x = Number(await layer.getAttribute(`${prefix}-x`));
  const y = Number(await layer.getAttribute(`${prefix}-y`));
  expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
  return { x: layerBox.x + x, y: layerBox.y + y };
}

async function setupBoxAndOpenMove(
  page: Page,
  harness: HarnessClient,
  driver: InputDriver,
  testInfo: TestInfo,
): Promise<void> {
  await harness.waitForSolverReady();
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: 20, dy: 20 });
  await driver.tap({ dx: 140, dy: 120 });
  await page.getByTestId('tool-popup-apply').click();

  await harness.startKernel();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: 480_000,
  });
  await page.getByTestId('rail-part-extrude').click();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

  if (testInfo.project.name === 'desktop-mouse') {
    const canvas = await page.getByTestId('world-view-canvas').boundingBox();
    if (!canvas) throw new Error('world-view-canvas box missing');
    await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  } else {
    await driver.tap({ dx: 0, dy: 0 });
  }
  await page.getByTestId('rail-move').click();
  await expect(page.getByTestId('move-panel')).toBeVisible();
  await expect(page.getByTestId('move-gizmo-layer')).toBeVisible();
}

async function verifyPart3dGizmoLocks(
  page: Page,
  harness: HarnessClient,
  cdp: CDPSession | null,
): Promise<void> {
  const layer = page.getByTestId('move-gizmo-layer');
  const layerBox = await layer.boundingBox();
  if (!layerBox) throw new Error('move-gizmo-layer boundingBox missing');

  const center = await readAnchor(layer, layerBox, 'data-center');
  const xTip = await readAnchor(layer, layerBox, 'data-x-tip');
  const xLen = Math.hypot(xTip.x - center.x, xTip.y - center.y);
  const ux = (xTip.x - center.x) / xLen;
  const uy = (xTip.y - center.y) / xLen;
  const xStart = {
    x: center.x + (xTip.x - center.x) * 0.72,
    y: center.y + (xTip.y - center.y) * 0.72,
  };
  await runLockedDragCheck({
    page,
    harness,
    cdp,
    from: xStart,
    to: { x: xStart.x + ux * 55, y: xStart.y + uy * 55 },
    touchId: 31,
  });
  expect(Number(await layer.getAttribute('data-delta-x'))).not.toBe(0);

  // Plane XY drag keeps camera locked and moves X/Y delta
  const planeXy = await readAnchor(layer, layerBox, 'data-plane-xy');
  const beforePlaneX = await layer.getAttribute('data-delta-x');
  const beforePlaneY = await layer.getAttribute('data-delta-y');
  await runLockedDragCheck({
    page,
    harness,
    cdp,
    from: planeXy,
    to: { x: planeXy.x + 38, y: planeXy.y + 24 },
    touchId: 32,
  });
  const afterPlaneX = await layer.getAttribute('data-delta-x');
  const afterPlaneY = await layer.getAttribute('data-delta-y');
  expect(afterPlaneX !== beforePlaneX || afterPlaneY !== beforePlaneY).toBe(true);

  // Center drag keeps camera locked and translates object
  const updatedCenter = await readAnchor(layer, layerBox, 'data-center');
  const beforeCenterZ = await layer.getAttribute('data-delta-z');
  const beforeCenterX = await layer.getAttribute('data-delta-x');
  await runLockedDragCheck({
    page,
    harness,
    cdp,
    from: updatedCenter,
    to: { x: updatedCenter.x + 36, y: updatedCenter.y - 26 },
    touchId: 33,
  });
  const afterCenterZ = await layer.getAttribute('data-delta-z');
  const afterCenterX = await layer.getAttribute('data-delta-x');
  expect(afterCenterX !== beforeCenterX || afterCenterZ !== beforeCenterZ).toBe(true);

  // Rotate Z ring drag (tangential vector perpendicular to center -> rotZ) keeps camera locked
  await page.getByTestId('move-mode-rotate').click();
  await expect(layer).toHaveAttribute('data-gizmo-mode', 'rotate');
  const nextBox = await layer.boundingBox();
  if (!nextBox) throw new Error('move-gizmo-layer boundingBox missing before rotate');
  const rotCenter = await readAnchor(layer, nextBox, 'data-center');
  const rotZ = await readAnchor(layer, nextBox, 'data-rot-z');
  const rLen = Math.max(1, Math.hypot(rotZ.x - rotCenter.x, rotZ.y - rotCenter.y));
  const rx = (rotZ.x - rotCenter.x) / rLen;
  const ry = (rotZ.y - rotCenter.y) / rLen;
  await runLockedDragCheck({
    page,
    harness,
    cdp,
    from: rotZ,
    to: { x: rotZ.x - ry * 48, y: rotZ.y + rx * 48 },
    touchId: 34,
  });
  expect(Number(await layer.getAttribute('data-rot-z'))).not.toBe(0);

  // Scale center cube + X tip drags keep camera locked
  await page.getByTestId('move-mode-scale').click();
  await expect(layer).toHaveAttribute('data-gizmo-mode', 'scale');
  const scaleBox = await layer.boundingBox();
  if (!scaleBox) throw new Error('move-gizmo-layer boundingBox missing before scale');
  const scaleCenter = await readAnchor(layer, scaleBox, 'data-center');
  await runLockedDragCheck({
    page,
    harness,
    cdp,
    from: scaleCenter,
    to: { x: scaleCenter.x + 36, y: scaleCenter.y - 24 },
    touchId: 35,
  });
  expect(Number(await layer.getAttribute('data-scale-x'))).not.toBe(1);
  await page.getByTestId('move-mode-move').click();
  await expect(layer).toHaveAttribute('data-gizmo-mode', 'move');
}

async function verifyEscapeCancelAndUnlock(
  page: Page,
  harness: HarnessClient,
  driver: InputDriver,
  cdp: CDPSession | null,
): Promise<void> {
  const layer = page.getByTestId('move-gizmo-layer');
  const layerBox = await layer.boundingBox();
  if (!layerBox) throw new Error('move-gizmo-layer boundingBox missing');
  const center = await readAnchor(layer, layerBox, 'data-center');
  const xTip = await readAnchor(layer, layerBox, 'data-x-tip');
  const xStart = {
    x: center.x + (xTip.x - center.x) * 0.72,
    y: center.y + (xTip.y - center.y) * 0.72,
  };

  const beforeEsc = (await harness.readHarnessState()).camera;
  if (cdp) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: Math.round(xStart.x), y: Math.round(xStart.y), id: 41 }],
    });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: Math.round(xStart.x + 30), y: Math.round(xStart.y), id: 41 }],
    });
    await page.keyboard.press('Escape');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(xStart.x, xStart.y);
    await page.mouse.down();
    await page.mouse.move(xStart.x + 30, xStart.y, { steps: 4 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
  }
  await expect(layer).toHaveAttribute('data-gizmo-dragging', '');
  expectCameraLocked(beforeEsc, (await harness.readHarnessState()).camera);

  // Immediately after gizmo drag finishes / cancels, empty-canvas orbit MUST unlock and move camera.
  const emptyOffset = { dx: 140, dy: -155 };
  const beforeOrbit = (await harness.readHarnessState()).camera;
  await driver.viewOrbit(emptyOffset, { dx: -90, dy: 55 }, 8);
  const afterOrbit = (await harness.readHarnessState()).camera;
  expect(positionDistance(beforeOrbit, afterOrbit)).toBeGreaterThan(0.5);

  if (cdp) {
    const beforePan = (await harness.readHarnessState()).camera;
    await driver.viewPan(emptyOffset, { dx: -60, dy: 45 }, 6);
    expect(positionDistance(beforePan, (await harness.readHarnessState()).camera)).toBeGreaterThan(
      0.2,
    );
  }
}

async function verifySketch2dGizmoLock(
  page: Page,
  harness: HarnessClient,
  driver: InputDriver,
  cdp: CDPSession | null,
): Promise<void> {
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: 20, dy: 20 });
  await driver.tap({ dx: 140, dy: 120 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-select').click();
  await page.getByTestId('rail-move').click();
  await expect(page.getByTestId('move-gizmo-layer')).toBeVisible();

  const xHandle = await page.getByTestId('move-gizmo-axis-x').boundingBox();
  if (!xHandle) throw new Error('move-gizmo-axis-x box missing');
  const sx = xHandle.x + xHandle.width / 2;
  const sy = xHandle.y + xHandle.height / 2;
  await runLockedDragCheck({
    page,
    harness,
    cdp,
    from: { x: sx, y: sy },
    to: { x: sx + 45, y: sy },
    touchId: 51,
  });
  await expect(page.getByTestId('move-x')).not.toHaveText('0.00 mm');
  await page.getByTestId('move-cancel').click();
  await expect(page.getByTestId('move-gizmo-layer')).toHaveCount(0);

  const beforeOrbit = (await harness.readHarnessState()).camera;
  await driver.viewOrbit({ dx: 140, dy: -155 }, { dx: -80, dy: 45 }, 8);
  expect(positionDistance(beforeOrbit, (await harness.readHarnessState()).camera)).toBeGreaterThan(
    0.5,
  );
}

test.describe('Gizmo drag camera lock', () => {
  test('locks viewport camera during 3D/2D gizmo drags on desktop mouse and inner-screen touch, then unlocks cleanly', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'inner-screen-pen',
      'Verified on desktop-mouse and inner-screen-touch.',
    );
    test.setTimeout(300_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    const cdp =
      testInfo.project.name === 'inner-screen-touch'
        ? await page.context().newCDPSession(page)
        : null;

    await setupBoxAndOpenMove(page, harness, driver, testInfo);
    await verifyPart3dGizmoLocks(page, harness, cdp);
    await verifyEscapeCancelAndUnlock(page, harness, driver, cdp);
    await verifySketch2dGizmoLock(page, harness, driver, cdp);
  });
});
