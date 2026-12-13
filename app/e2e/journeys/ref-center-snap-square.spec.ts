import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  gotoApp,
  type HarnessUniversalSnapTarget,
} from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

const KERNEL_WAIT_MS = 480_000;

async function maybeShot(page: Page, name: string): Promise<void> {
  const shotDir = process.env['REF_SNAP_SQ_SHOT_DIR'];
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: path.join(shotDir, name) });
}

async function toPagePoint(
  page: Page,
  screen: { readonly x: number; readonly y: number },
): Promise<{ readonly x: number; readonly y: number }> {
  const box = await page.getByTestId('world-view-canvas').boundingBox();
  if (!box) throw new Error('world-view-canvas boundingBox missing');
  return { x: box.x + screen.x, y: box.y + screen.y };
}

async function hoverSnapTarget(
  page: Page,
  target: HarnessUniversalSnapTarget,
  offsetPx = { x: 2, y: 2 },
): Promise<{ readonly x: number; readonly y: number }> {
  const pt = await toPagePoint(page, target.screen);
  const px = pt.x + offsetPx.x;
  const py = pt.y + offsetPx.y;
  await page.mouse.move(px, py);
  return { x: px, y: py };
}

async function hoverSnapTargetTowardFace(
  page: Page,
  target: HarnessUniversalSnapTarget,
  faceCenter: HarnessUniversalSnapTarget,
  stepPx = 4,
): Promise<{ readonly x: number; readonly y: number }> {
  const dx = faceCenter.screen.x - target.screen.x;
  const dy = faceCenter.screen.y - target.screen.y;
  const len = Math.hypot(dx, dy);
  const offset = len > 1e-3 ? { x: (dx / len) * stepPx, y: (dy / len) * stepPx } : { x: 0, y: 0 };
  return hoverSnapTarget(page, target, offset);
}

function highestRectFaceTargets(targets: readonly HarnessUniversalSnapTarget[]): {
  readonly faceCenter: HarnessUniversalSnapTarget | undefined;
  readonly midpoints: readonly HarnessUniversalSnapTarget[];
} {
  const rectCenters = targets.filter(
    (t) =>
      t.kind === 'face-center' &&
      t.crossSection?.shape === 'rect' &&
      t.screen.visible &&
      (t.normal?.z ?? 0) > 0.3,
  );
  rectCenters.sort((a, b) => (b.normal?.z ?? 0) - (a.normal?.z ?? 0) || b.worldMm.z - a.worldMm.z);
  const topCenter = rectCenters[0];
  if (!topCenter || topCenter.faceId === undefined) {
    return { faceCenter: undefined, midpoints: [] };
  }
  const midpoints = targets.filter(
    (t) =>
      t.kind === 'rect-midpoint' &&
      t.faceId === topCenter.faceId &&
      t.featureId === topCenter.featureId &&
      t.screen.visible,
  );
  return { faceCenter: topCenter, midpoints };
}

async function setupSquarePrism(
  page: Page,
  testInfo: TestInfo,
  captureSketchShot = false,
): Promise<{
  readonly harness: ReturnType<typeof createHarnessClient>;
  readonly driver: Awaited<ReturnType<typeof createInputDriver>>;
}> {
  await gotoApp(page);
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();

  // Draw a 40 x 40 mm square centered at (20, 20) using Corner Rectangle.
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 160, dy: -160 });
  await page.getByTestId('tool-popup-apply').click();

  if (captureSketchShot) {
    // 2D Sketch cross-section hover checks on the drawn 40x40 square.
    await page.getByTestId('rail-tool-sketch.line').click();
    const box = await page.getByTestId('sketch-svg').boundingBox();
    if (!box) throw new Error('sketch-svg missing');
    const centerPageX = box.x + box.width / 2 + 80;
    const centerPageY = box.y + box.height / 2 - 80;

    await page.mouse.move(centerPageX + 2, centerPageY - 2);
    await expect(page.getByTestId('sketch-snap-overlay')).toHaveAttribute(
      'data-snap-kind',
      'face-center',
    );
    await expect(page.getByTestId('sketch-snap-overlay')).toHaveAttribute(
      'data-snap-label',
      'Snap · Face Center',
    );
    await expect(page.getByTestId('sketch-cross-section-guide')).toHaveAttribute(
      'data-snap-shape',
      'rect',
    );
    await maybeShot(page, 'app-03-sketch-rect-desktop.png');

    // Verify Top, Right, Bottom, Left 2D sketch edge cross-section midpoints too.
    const edgeOffsets = [
      { dx: 0, dy: -80, label: 'Snap · Midpoint (Top)' },
      { dx: 80, dy: 0, label: 'Snap · Midpoint (Right)' },
      { dx: 0, dy: 80, label: 'Snap · Midpoint (Bottom)' },
      { dx: -80, dy: 0, label: 'Snap · Midpoint (Left)' },
    ] as const;
    for (const off of edgeOffsets) {
      await page.mouse.move(centerPageX + off.dx + 1, centerPageY + off.dy - 1);
      await expect(page.getByTestId('sketch-snap-overlay')).toHaveAttribute(
        'data-snap-label',
        off.label,
      );
      await expect(page.getByTestId('sketch-cross-section-guide')).toHaveAttribute(
        'data-snap-shape',
        'rect',
      );
    }
    await page.keyboard.press('Escape');
  }

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });

  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
    timeout: 60_000,
  });
  await settledCamera(() => harness.readHarnessState());
  return { harness, driver };
}

test.describe('Square and rectangle cross-section autosnap', () => {
  test('desktop: hovers 2D & 3D square cross-sections, syncs Measure Hover Target live, rotates body coplanar, and verifies Transform Pick Origin', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const { harness, driver } = await setupSquarePrism(page, testInfo, true);
    try {
      const targets = await harness.queryUniversalSnapTargets();
      const { faceCenter, midpoints } = highestRectFaceTargets(targets);
      expect(faceCenter).toBeDefined();
      expect(midpoints).toHaveLength(4);
      if (!faceCenter) return;

      // 1. Open Measure 2-point -> Hover Target starts at None, then matches every hovered target live.
      await page.keyboard.press('m');
      await expect(page.getByTestId('measure-card')).toBeVisible();
      await page.getByTestId('measure-mode-two-point').click();
      await expect(page.getByTestId('measure-hover-target-value')).toHaveText('None');

      await hoverSnapTarget(page, faceCenter);
      await expect(page.getByTestId('ref-snap-overlay')).toHaveAttribute(
        'data-snap-kind',
        'face-center',
      );
      await expect(page.getByTestId('ref-snap-overlay')).toHaveAttribute('data-snap-shape', 'rect');
      await expect(page.getByTestId('ref-cross-section-guides')).toBeVisible();
      await expect(page.getByTestId('measure-hover-target-value')).toHaveText('Face Center');

      const expectedLabels = [
        { dir: 'left', label: 'Midpoint (Left)' },
        { dir: 'bottom', label: 'Midpoint (Bottom)' },
        { dir: 'right', label: 'Midpoint (Right)' },
        { dir: 'top', label: 'Midpoint (Top)' },
      ] as const;
      for (const item of expectedLabels) {
        const pt = midpoints.find((m) => m.quadrant === item.dir);
        expect(pt).toBeDefined();
        if (!pt) continue;
        await hoverSnapTargetTowardFace(page, pt, faceCenter);
        await expect(page.getByTestId('ref-snap-overlay')).toHaveAttribute(
          'data-snap-kind',
          'rect-midpoint',
        );
        await expect(page.getByTestId('ref-snap-overlay')).toHaveAttribute(
          'data-snap-quadrant',
          item.dir,
        );
        await expect(page.getByTestId('ref-snap-pill')).toContainText(item.label);
        await expect(page.getByTestId('measure-hover-target-value')).toHaveText(item.label);
      }
      await maybeShot(page, 'app-01-square-cross-desktop.png');

      // 2. Measure 2-point distance from Left midpoint to Right midpoint = 40.00 mm.
      const leftMid = midpoints.find((m) => m.quadrant === 'left');
      const rightMid = midpoints.find((m) => m.quadrant === 'right');
      const topMid = midpoints.find((m) => m.quadrant === 'top');
      if (!leftMid || !rightMid || !topMid) return;

      const lp = await hoverSnapTarget(page, leftMid);
      await page.mouse.click(lp.x, lp.y);
      const rp = await hoverSnapTarget(page, rightMid);
      await page.mouse.click(rp.x, rp.y);
      await expect(page.getByTestId('measure-card-distance')).toHaveText('40.00 mm');

      // Turning Snap OFF clears Hover Target and overlay immediately, then toggle back ON.
      await page.getByTestId('measure-snap-toggle').click();
      await expect(page.getByTestId('measure-hover-target-value')).toHaveText('None');
      await expect(page.getByTestId('ref-snap-overlay')).toHaveCount(0);
      await page.getByTestId('measure-snap-toggle').click();
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('measure-card')).toHaveCount(0);

      // 3. Rotate square prism 35 deg X + 25 deg Z -> cross-section midpoints stay aligned on rotated face.
      const pickPt = await toPagePoint(page, faceCenter.screen);
      await page.mouse.click(pickPt.x, pickPt.y);
      await page.getByTestId('rail-rotate').click();
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await page.getByTestId('move-rx').click();
      await enterNumericValue(page, driver.kind, '35', 'done');
      await page.getByTestId('move-rz').click();
      await enterNumericValue(page, driver.kind, '25', 'done');
      await page.getByTestId('move-apply').click();
      await expect(page.getByTestId('move-panel')).toHaveCount(0);
      await settledCamera(() => harness.readHarnessState());

      const rotTargets = await harness.queryUniversalSnapTargets();
      const rotRect = highestRectFaceTargets(rotTargets);
      expect(rotRect.faceCenter).toBeDefined();
      expect(rotRect.midpoints).toHaveLength(4);
      const rotRight = rotRect.midpoints.find((m) => m.quadrant === 'right');
      if (rotRight && rotRight.normal && rotRect.faceCenter) {
        const rel = {
          x: rotRight.worldMm.x - rotRect.faceCenter.worldMm.x,
          y: rotRight.worldMm.y - rotRect.faceCenter.worldMm.y,
          z: rotRight.worldMm.z - rotRect.faceCenter.worldMm.z,
        };
        const planeErr = Math.abs(
          rel.x * rotRight.normal.x + rel.y * rotRight.normal.y + rel.z * rotRight.normal.z,
        );
        expect(planeErr).toBeLessThan(0.05);

        await page.keyboard.press('m');
        await page.getByTestId('measure-mode-two-point').click();
        await hoverSnapTargetTowardFace(page, rotRight, rotRect.faceCenter);
        await expect(page.getByTestId('ref-snap-overlay')).toHaveAttribute(
          'data-snap-kind',
          'rect-midpoint',
        );
        await expect(page.getByTestId('measure-hover-target-value')).toHaveText('Midpoint (Right)');
        await maybeShot(page, 'app-02-rotated-rect-desktop.png');
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
      }

      // 4. Shared provider in Transform Pick Origin: select rotated body, then pick rotated Midpoint (Right).
      if (rotRect.faceCenter) {
        const bodyPt = await toPagePoint(page, rotRect.faceCenter.screen);
        await page.mouse.click(bodyPt.x, bodyPt.y);
      }
      await page.getByTestId('rail-move').click();
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await page.getByTestId('transform-origin-pick').click();
      if (rotRight && rotRect.faceCenter) {
        const pickOriginPt = await hoverSnapTargetTowardFace(page, rotRight, rotRect.faceCenter);
        await expect(page.getByTestId('ref-snap-overlay')).toHaveAttribute(
          'data-snap-kind',
          'rect-midpoint',
        );
        await page.mouse.click(pickOriginPt.x, pickOriginPt.y);
        await expect(page.getByTestId('transform-origin-value')).toContainText('Midpoint (Right)');
      }
    } finally {
      await driver.dispose();
    }
  });

  test('inner-screen touch: snaps 2-point measure across square midpoints, updates Hover Target, and clears fold', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(240_000);
    const { harness, driver } = await setupSquarePrism(page, testInfo, false);
    try {
      const targets = await harness.queryUniversalSnapTargets();
      const { midpoints } = highestRectFaceTargets(targets);
      const leftMid = midpoints.find((m) => m.quadrant === 'left');
      const rightMid = midpoints.find((m) => m.quadrant === 'right');
      expect(leftMid).toBeDefined();
      expect(rightMid).toBeDefined();
      if (!leftMid || !rightMid) return;

      await page.getByTestId('rail-measure').click();
      await expect(page.getByTestId('measure-card')).toBeVisible();
      await page.getByTestId('measure-mode-two-point').click();

      const cardBox = await page.getByTestId('measure-card').boundingBox();
      expect(cardBox).not.toBeNull();
      if (cardBox) expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(376);

      const lp = await toPagePoint(page, leftMid.screen);
      const rp = await toPagePoint(page, rightMid.screen);
      await page.touchscreen.tap(lp.x + 2, lp.y - 2);
      await page.touchscreen.tap(rp.x - 2, rp.y + 2);
      await expect(page.getByTestId('measure-card-distance')).toHaveText('40.00 mm');

      await hoverSnapTarget(page, leftMid);
      await expect(page.getByTestId('measure-hover-target-value')).toHaveText('Midpoint (Left)');
      await maybeShot(page, 'app-04-inner-screen.png');
    } finally {
      await driver.dispose();
    }
  });
});
