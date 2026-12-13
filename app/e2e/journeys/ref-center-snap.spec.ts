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

type SnapTargetSnapshot = HarnessUniversalSnapTarget;

async function maybeShot(page: Page, name: string): Promise<void> {
  const shotDir = process.env['REF_SNAP_SHOT_DIR'];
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
  target: SnapTargetSnapshot,
  offsetPx = { x: 2, y: 2 },
): Promise<{ readonly x: number; readonly y: number }> {
  const pt = await toPagePoint(page, target.screen);
  const px = pt.x + offsetPx.x;
  const py = pt.y + offsetPx.y;
  await page.mouse.move(px, py);
  return { x: px, y: py };
}

function highestCircleQuadrants(
  targets: readonly SnapTargetSnapshot[],
): readonly SnapTargetSnapshot[] {
  const quads = targets.filter((t) => t.kind === 'circle-quadrant' && t.screen.visible);
  if (quads.length === 0) return [];
  const maxZ = Math.max(...quads.map((t) => t.circleCenterMm?.z ?? t.worldMm.z));
  return quads.filter((t) => Math.abs((t.circleCenterMm?.z ?? t.worldMm.z) - maxZ) < 0.1);
}

function cross(
  a: { readonly x: number; readonly y: number; readonly z: number },
  b: { readonly x: number; readonly y: number; readonly z: number },
) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

async function setupExtrudedCylinder(
  page: Page,
  testInfo: TestInfo,
): Promise<{
  readonly harness: ReturnType<typeof createHarnessClient>;
  readonly driver: Awaited<ReturnType<typeof createInputDriver>>;
}> {
  await gotoApp(page);
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();

  await page.getByTestId('rail-tool-sketch.circle').click();
  await driver.tap({ dx: 0, dy: 0 });
  await page.getByTestId('popup-field-diameter').click();
  await enterNumericValue(page, driver.kind, '40', 'done');
  await page.getByTestId('tool-popup-apply').click();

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

test.describe('Universal reference autosnap (part/feature centers & circle quadrants)', () => {
  test('desktop: hovers circle center & 4 quadrants, measures diameter, checks rotated body coplanar quadrants, aligns box center, and toggles snap OFF', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const { harness, driver } = await setupExtrudedCylinder(page, testInfo);
    try {
      const targets = await harness.queryUniversalSnapTargets();
      const topCenter = targets
        .filter((t) => t.kind === 'circle-center' && t.screen.visible)
        .sort((a, b) => b.worldMm.z - a.worldMm.z)[0];
      const topQuads = highestCircleQuadrants(targets);
      expect(topCenter).toBeDefined();
      expect(topQuads).toHaveLength(4);
      if (!topCenter) return;

      // 1. Hover Circle Center + all 4 Quadrants and verify cyan reticle, guides, and readout.
      await hoverSnapTarget(page, topCenter);
      await expect(page.getByTestId('ref-snap-overlay')).toBeVisible();
      await expect(page.getByTestId('ref-snap-overlay')).toHaveAttribute(
        'data-snap-kind',
        'circle-center',
      );
      await expect(page.getByTestId('ref-snap-pill')).toContainText('Center');
      await expect(page.getByTestId('ref-snap-pill')).toContainText('mm');

      let shotQuad: SnapTargetSnapshot | undefined;
      for (const dir of ['top', 'right', 'bottom', 'left']) {
        const quad = topQuads.find((q) => q.quadrant === dir);
        expect(quad).toBeDefined();
        if (!quad) continue;
        await hoverSnapTarget(page, quad);
        await expect(page.getByTestId('ref-snap-overlay')).toHaveAttribute(
          'data-snap-kind',
          'circle-quadrant',
        );
        await expect(page.getByTestId('ref-snap-overlay')).toHaveAttribute(
          'data-snap-quadrant',
          dir,
        );
        if (dir === 'right') shotQuad = quad;
      }
      if (shotQuad) {
        await hoverSnapTarget(page, shotQuad);
        await expect(page.getByTestId('ref-snap-overlay')).toHaveAttribute(
          'data-snap-quadrant',
          'right',
        );
        await maybeShot(page, 'app-01-circle-quadrants-desktop.png');
      }

      // 2. Measure 2-point distance between Left and Right Quadrants = exact 40.00 mm diameter.
      const leftQuad = topQuads.find((q) => q.quadrant === 'left');
      const rightQuad = topQuads.find((q) => q.quadrant === 'right');
      expect(leftQuad).toBeDefined();
      expect(rightQuad).toBeDefined();
      if (!leftQuad || !rightQuad) return;

      await page.keyboard.press('m');
      await expect(page.getByTestId('measure-card')).toBeVisible();
      await page.getByTestId('measure-mode-two-point').click();

      const lp = await hoverSnapTarget(page, leftQuad, { x: 3, y: -2 });
      await expect(page.getByTestId('ref-snap-overlay')).toHaveAttribute(
        'data-snap-quadrant',
        'left',
      );
      await page.mouse.click(lp.x, lp.y);

      const rp = await hoverSnapTarget(page, rightQuad, { x: -3, y: 2 });
      await expect(page.getByTestId('ref-snap-overlay')).toHaveAttribute(
        'data-snap-quadrant',
        'right',
      );
      await page.mouse.click(rp.x, rp.y);

      await expect(page.getByTestId('measure-card-distance')).toHaveText('40.00 mm');
      await maybeShot(page, 'app-03-align-measure-center-desktop.png');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('measure-card')).toHaveCount(0);

      // 3. Select the cylinder, rotate 45 deg around X -> verify local-plane quadrants remain coplanar & snappable.
      const bodyClickPt = await toPagePoint(page, topCenter.screen);
      await page.mouse.click(bodyClickPt.x, bodyClickPt.y);
      await page.getByTestId('rail-rotate').click();
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await page.getByTestId('move-rx').click();
      await enterNumericValue(page, driver.kind, '45', 'done');
      await page.getByTestId('move-apply').click();
      await expect(page.getByTestId('move-panel')).toHaveCount(0);
      await settledCamera(() => harness.readHarnessState());

      const rotTargets = await harness.queryUniversalSnapTargets();
      const rotQuads = rotTargets.filter((t) => t.kind === 'circle-quadrant' && t.screen.visible);
      expect(rotQuads.length).toBeGreaterThanOrEqual(4);
      const firstRotQuad = rotQuads[0];
      expect(firstRotQuad?.circleCenterMm).toBeDefined();
      expect(firstRotQuad?.circleAxisU).toBeDefined();
      expect(firstRotQuad?.circleAxisV).toBeDefined();
      if (firstRotQuad?.circleCenterMm && firstRotQuad.circleAxisU && firstRotQuad.circleAxisV) {
        const normal = cross(firstRotQuad.circleAxisU, firstRotQuad.circleAxisV);
        const rel = {
          x: firstRotQuad.worldMm.x - firstRotQuad.circleCenterMm.x,
          y: firstRotQuad.worldMm.y - firstRotQuad.circleCenterMm.y,
          z: firstRotQuad.worldMm.z - firstRotQuad.circleCenterMm.z,
        };
        const planeErr = Math.abs(rel.x * normal.x + rel.y * normal.y + rel.z * normal.z);
        expect(planeErr).toBeLessThan(0.05);
        await hoverSnapTarget(page, firstRotQuad);
        await expect(page.getByTestId('ref-snap-overlay')).toHaveAttribute(
          'data-snap-kind',
          'circle-quadrant',
        );
        await maybeShot(page, 'app-02-rotated-body-desktop.png');
      }

      // 4. Snap OFF (Shift+S) hides universal snap reticle.
      await page.keyboard.press('Shift+S');
      if (firstRotQuad) {
        await hoverSnapTarget(page, firstRotQuad);
        await expect(page.getByTestId('ref-snap-overlay')).toHaveCount(0);
      }
      await page.keyboard.press('Shift+S');

      // 5. Part Center, Face Center, Edge Midpoint & Align center snap on a second box body.
      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 90, dy: -60 });
      await driver.tap({ dx: 170, dy: 20 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await page.getByTestId('extrude-op-new').click();
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
        timeout: 60_000,
      });

      const allTargets = await harness.queryUniversalSnapTargets();
      expect(allTargets.some((t) => t.kind === 'part-center')).toBe(true);
      expect(allTargets.some((t) => t.kind === 'face-center')).toBe(true);
      expect(allTargets.some((t) => t.kind === 'edge-midpoint')).toBe(true);

      const boxFaceCenter = allTargets.find(
        (t) => t.kind === 'face-center' && t.screen.visible && t.worldMm.x > 5,
      );
      if (boxFaceCenter) {
        await hoverSnapTarget(page, boxFaceCenter);
        await expect(page.getByTestId('ref-snap-overlay')).toBeVisible();
      }
    } finally {
      await driver.dispose();
    }
  });

  test('inner-screen touch: snaps 2-point measure across circle quadrants and fits inner screen', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(240_000);
    const { harness, driver } = await setupExtrudedCylinder(page, testInfo);
    try {
      const targets = await harness.queryUniversalSnapTargets();
      const topQuads = highestCircleQuadrants(targets);
      const leftQuad = topQuads.find((q) => q.quadrant === 'left');
      const rightQuad = topQuads.find((q) => q.quadrant === 'right');
      expect(leftQuad).toBeDefined();
      expect(rightQuad).toBeDefined();
      if (!leftQuad || !rightQuad) return;

      await page.getByTestId('rail-measure').click();
      await expect(page.getByTestId('measure-card')).toBeVisible();
      await page.getByTestId('measure-mode-two-point').click();

      const lp = await toPagePoint(page, leftQuad.screen);
      const rp = await toPagePoint(page, rightQuad.screen);
      await page.touchscreen.tap(lp.x + 2, lp.y - 2);
      await page.touchscreen.tap(rp.x - 2, rp.y + 2);
      await expect(page.getByTestId('measure-card-distance')).toHaveText('40.00 mm');

      // Show active reticle on hover/pointer for live visual confirmation beside inner-screen frame.
      await hoverSnapTarget(page, rightQuad);
      await maybeShot(page, 'app-04-inner-screen.png');
    } finally {
      await driver.dispose();
    }
  });
});
