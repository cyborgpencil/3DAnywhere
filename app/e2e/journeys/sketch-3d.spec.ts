import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.SKETCH_3D_SHOT_DIR ?? '';

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

function trackPageErrors(page: Page): () => void {
  const errors: string[] = [];
  const onConsole = (msg: ConsoleMessage): void => {
    if (msg.type() === 'error') errors.push(msg.text());
  };
  const onPageError = (err: Error): void => {
    errors.push(err.message);
  };
  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  return () => {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
    expect(errors).toEqual([]);
  };
}

async function placeCoord(
  page: Page,
  coords: { readonly x: number; readonly y: number; readonly z: number },
): Promise<void> {
  await page.getByTestId('sketch-3d-coord-x').fill(String(coords.x));
  await page.getByTestId('sketch-3d-coord-y').fill(String(coords.y));
  await page.getByTestId('sketch-3d-coord-z').fill(String(coords.z));
  await page.getByTestId('sketch-3d-place').click();
}

test.describe('Full 3D Sketch (sketch3d)', () => {
  test('desktop-mouse: 3D Sketch triad, XYZ placement, constraints, Global Undo/Redo & Part Sweep', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop mouse only.');
    test.setTimeout(240_000);

    const assertNoErrors = trackPageErrors(page);
    await gotoApp(page);
    page.setDefaultTimeout(15_000);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();

      // 1. Draw a 2D circular profile on XY (`Sketch 1`) so Sweep can sweep along the 3D spine.
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 20, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();

      // 2. Switch to Part mode and enter 3D Sketch from Part `Sketch` flyout -> `3D Sketch`.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
      await page.getByTestId('rail-part-sketch').click();
      await expect(page.getByTestId('part-sketch-3d')).toBeVisible();
      await page.getByTestId('part-sketch-3d').click();

      await expect(page.getByTestId('mode-dropdown')).toContainText('Draw');
      await expect(page.getByTestId('sketch-3d-strip')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('world-view-canvas')).toBeVisible();

      // Switch work plane to XZ and step depth offset to verify triad HUD controls.
      await page.getByTestId('sketch-3d-plane-xz').click();
      await page.getByTestId('sketch-3d-axis-z').click();
      await expect(page.getByTestId('sketch-3d-axis-z')).toHaveClass(/s3d-btn--on/);

      // Place non-planar 3D line chain across X, Y, Z coordinates.
      await placeCoord(page, { x: 0, y: 0, z: 0 });
      await placeCoord(page, { x: 2, y: 0, z: 25 });
      await placeCoord(page, { x: 22, y: 14, z: 48 });
      await page.getByTestId('sketch-3d-finish').click();
      await saveShot(page, 'app-01.png');

      // 3. Apply Fix & Along-Z constraints on the last segment, verify solved DOF/coords + Global Undo/Redo.
      const beforeDoc = await harness.readDocument();
      const s3dId = beforeDoc.activeSketchId ?? '';
      expect(s3dId).not.toBe('');
      await page.getByTestId('sketch-3d-constrain-fix').click();
      await page.getByTestId('sketch-3d-constrain-along-z').click();
      await expect(page.getByTestId('sketch-3d-dof')).toContainText('DOF');

      const afterConstraintDoc = await harness.readDocument();
      const skAfter = afterConstraintDoc.nodes[s3dId];
      expect(skAfter?.kind).toBe('sketch');
      if (skAfter?.kind === 'sketch') {
        expect(Object.keys(skAfter.constraints).length).toBeGreaterThanOrEqual(2);
      }
      await saveShot(page, 'app-02.png');

      // Global Undo removes the latest constraint; Global Redo brings it back.
      await page.keyboard.press('Control+z');
      await expect
        .poll(async () => {
          const d = await harness.readDocument();
          const n = d.nodes[s3dId];
          return n?.kind === 'sketch' ? Object.keys(n.constraints).length : 0;
        })
        .toBeLessThan(2);
      await page.keyboard.press('Control+y');
      await expect
        .poll(async () => {
          const d = await harness.readDocument();
          const n = d.nodes[s3dId];
          return n?.kind === 'sketch' ? Object.keys(n.constraints).length : 0;
        })
        .toBeGreaterThanOrEqual(2);

      // 4. Undo constraints so Sweep path has clean non-planar spine, then switch to Part -> Sweep.
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
        timeout: KERNEL_WAIT_MS,
      });

      await page.getByTestId('rail-part-more').click();
      await page.getByTestId('part-more-sweep').click();
      await expect(page.getByTestId('sweep-panel')).toBeVisible();
      await expect(page.getByTestId('sweep-path')).toContainText('(3D)');
      await page.getByTestId('sweep-apply').click();
      await expect(page.getByTestId('sweep-panel')).toHaveCount(0);

      await expect
        .poll(
          async () =>
            Number(
              (await page.getByTestId('world-view-canvas').getAttribute('data-solid-count')) ?? '0',
            ),
          { timeout: 60_000 },
        )
        .toBeGreaterThanOrEqual(1);

      // Open Outliner to verify coexisting planar + 3D sketches with `3D` badge.
      if (!(await page.getByTestId('outliner-panel').isVisible())) {
        await page.getByTestId('rail-pull-right').click();
      }
      await expect(page.getByTestId('outliner-panel')).toContainText('3D');
      await saveShot(page, 'app-03.png');

      assertNoErrors();
    } finally {
      await driver.dispose();
    }
  });

  test('inner-screen-touch: crease-safe 3D Sketch HUD with >=44px work-plane and depth controls', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch only.');
    test.setTimeout(240_000);

    const assertNoErrors = trackPageErrors(page);
    await gotoApp(page);
    page.setDefaultTimeout(15_000);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: false });
      await harness.startKernel();

      // Switch to Draw Mode and launch 3D Sketch via LeftRail Plane flyout -> `3D Sketch`.
      await page.getByTestId('mode-dropdown').tap();
      await page.getByTestId('mode-draw').tap();
      await page.getByTestId('rail-sketch-plane').tap();
      await expect(page.getByTestId('sketch-plane-3d')).toBeVisible();
      await page.getByTestId('sketch-plane-3d').tap();

      const strip = page.getByTestId('sketch-3d-strip');
      await expect(strip).toBeVisible({ timeout: 20_000 });
      const stripBox = await strip.boundingBox();
      expect(stripBox).not.toBeNull();
      if (stripBox) {
        expect(stripBox.x + stripBox.width).toBeLessThanOrEqual(376);
      }

      // Every button inside the touch HUD must meet the 44x44 px touch target cap.
      const btnBoxes = await strip.locator('button').evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { w: r.width, h: r.height, id: el.getAttribute('data-testid') };
        }),
      );
      expect(btnBoxes.length).toBeGreaterThanOrEqual(6);
      for (const b of btnBoxes) {
        expect(b.w, `button ${String(b.id)} width`).toBeGreaterThanOrEqual(44);
        expect(b.h, `button ${String(b.id)} height`).toBeGreaterThanOrEqual(44);
      }

      await page.getByTestId('sketch-3d-plane-xz').tap();
      await page.getByTestId('sketch-3d-depth-inc').tap();
      await expect(page.getByTestId('sketch-3d-depth-val')).toContainText('+5 mm');
      await page.getByTestId('sketch-3d-place').tap();
      await saveShot(page, 'app-04.png');

      assertNoErrors();
    } finally {
      await driver.dispose();
    }
  });
});
