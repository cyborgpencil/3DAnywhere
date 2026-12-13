import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  gotoApp,
  type HarnessClient,
  type HarnessUniversalSnapTarget,
} from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

const KERNEL_WAIT_MS = 480_000;

async function maybeShot(page: Page, name: string): Promise<void> {
  const shotDir = process.env['PARAM_INTEROP_SHOT_DIR'];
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

async function tapPagePoint(
  page: Page,
  kind: 'mouse' | 'touch' | 'pen',
  pt: { readonly x: number; readonly y: number },
): Promise<void> {
  if (kind === 'touch') {
    await page.touchscreen.tap(pt.x, pt.y);
    return;
  }
  await page.mouse.click(pt.x, pt.y);
}

async function pollModelOk(harness: HarnessClient, expectedShapes: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status !== 'ok' || model.error !== null) return null;
        return model.shapes.length;
      },
      { timeout: 60_000 },
    )
    .toBe(expectedShapes);
}

async function generateOrganizerBin(page: Page, harness: HarnessClient): Promise<void> {
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-more').click();
  await page.getByTestId('part-more-param-addon').click();
  await expect(page.getByTestId('param-addon-panel')).toBeVisible();
  await page.getByTestId('param-addon-def-organizer-bin').click();
  await page.getByTestId('param-addon-configure').click();
  await page.getByTestId('param-addon-generate').click();
  await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
  await pollModelOk(harness, 1);
  await settledCamera(() => harness.readHarnessState());
}

function findOffsetSnapTarget(
  targets: readonly HarnessUniversalSnapTarget[],
  partCenter: HarnessUniversalSnapTarget,
): HarnessUniversalSnapTarget {
  const candidates = targets
    .filter(
      (t) =>
        t.kind === 'edge-midpoint' &&
        t.screen.visible &&
        t.screen.x >= 460 &&
        t.screen.x <= 1100 &&
        t.screen.y >= 120 &&
        t.screen.y <= 600 &&
        Math.hypot(t.worldMm.x - partCenter.worldMm.x, t.worldMm.y - partCenter.worldMm.y) > 8,
    )
    .sort((a, b) => b.screen.x - a.screen.x || a.screen.y - b.screen.y);
  const picked = candidates[0];
  if (!picked)
    throw new Error('No visible canvas edge-midpoint snap target clear of Transform panel');
  return picked;
}

test.use({ actionTimeout: 15_000 });

test.describe('Part Mode parametric interoperability & Move/Scale/Rotation checks', () => {
  test('desktop: combines Parametric Object with custom-pivot Move/Rotate/Scale, regenerates dimensions, undoes cleanly, and moves Split piece', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
      timeout: KERNEL_WAIT_MS,
    });

    await generateOrganizerBin(page, harness);
    const preModel = (await harness.readHarnessState()).model;
    const origBox = preModel?.shapes[0]?.boundingBoxMm;
    expect(origBox).toBeDefined();
    expect(Math.round(origBox?.max.z ?? 0)).toBe(35);

    // Select the Parametric Object solid and apply custom-pivot Move + Rotate + Uniform Scale
    const preTargets = await harness.queryUniversalSnapTargets();
    const partCenter = preTargets.find((t) => t.kind === 'part-center' && t.screen.visible);
    if (!partCenter) throw new Error('part-center snap target missing');
    const customPivot = findOffsetSnapTarget(preTargets, partCenter);
    await tapPagePoint(page, driver.kind, await toPagePoint(page, partCenter.screen));

    await page.getByTestId('rail-move').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();
    await page.getByTestId('transform-origin-pick').click();
    await tapPagePoint(page, driver.kind, await toPagePoint(page, customPivot.screen));
    await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute(
      'data-origin-custom',
      'true',
    );

    await page.getByTestId('move-x').click();
    await enterNumericValue(page, driver.kind, '25', 'done');
    await page.getByTestId('move-mode-rotate').click();
    await page.getByTestId('move-rz').click();
    await enterNumericValue(page, driver.kind, '30', 'done');
    await page.getByTestId('move-mode-scale').click();
    await page.getByTestId('move-sx').click();
    await enterNumericValue(page, driver.kind, '1.25', 'done');
    await page.waitForTimeout(200);
    await maybeShot(page, 'app-01-param-transform-desktop.png');
    await page.getByTestId('move-apply').click();
    await expect(page.getByTestId('move-panel')).toHaveCount(0);

    // Height was 35 mm * 1.25 = 43.75 mm (span ~ 44), and X center shifted + rotated away from 0
    await expect
      .poll(
        async () => {
          const shape = (await harness.readHarnessState()).model?.shapes[0];
          return shape ? Math.round(shape.boundingBoxMm.max.z - shape.boundingBoxMm.min.z) : null;
        },
        { timeout: 30_000 },
      )
      .toBe(44);
    const afterMoveBox = (await harness.readHarnessState()).model?.shapes[0]?.boundingBoxMm;
    const centerX1 = ((afterMoveBox?.min.x ?? 0) + (afterMoveBox?.max.x ?? 0)) / 2;
    expect(centerX1).toBeGreaterThan(15);

    // Edit Parametric Object H from 35 -> 56 mm; verify Move/Rotate/Scale stays intact (56 * 1.25 = 70)
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-edit-"]').first().click();
    await expect(page.getByTestId('param-addon-editing-badge')).toBeVisible();
    await page.getByTestId('param-addon-field-H').fill('56');
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);

    await expect
      .poll(
        async () => {
          const model = (await harness.readHarnessState()).model;
          if (model?.status !== 'ok' || model.error !== null) return null;
          const s = model.shapes[0];
          return s ? Math.round(s.boundingBoxMm.max.z - s.boundingBoxMm.min.z) : null;
        },
        { timeout: 60_000 },
      )
      .toBe(70);
    const afterRegenBox = (await harness.readHarnessState()).model?.shapes[0]?.boundingBoxMm;
    const centerX2 = ((afterRegenBox?.min.x ?? 0) + (afterRegenBox?.max.x ?? 0)) / 2;
    expect(Math.abs(centerX2 - centerX1)).toBeLessThan(2.5);
    await maybeShot(page, 'app-02-param-regen-preserved-desktop.png');

    // 1-step Undo rolls back height to 35 (height span = 44) while preserving Move/Rotate/Scale
    await page.keyboard.press('Control+z');
    await expect
      .poll(
        async () => {
          const s = (await harness.readHarnessState()).model?.shapes[0];
          return s ? Math.round(s.boundingBoxMm.max.z - s.boundingBoxMm.min.z) : null;
        },
        { timeout: 30_000 },
      )
      .toBe(44);

    // Downstream Split centered on transformed Parametric Object + Move one split piece (.A)
    await page.getByTestId('rail-part-split').click();
    await expect(page.getByTestId('split-panel')).toBeVisible();
    await page.getByTestId('split-center-btn').click();
    await page.getByTestId('split-apply').click();
    await expect(page.getByTestId('split-panel')).toHaveCount(0);
    await pollModelOk(harness, 2);

    const splitShapes = (await harness.readHarnessState()).model?.shapes ?? [];
    const pieceA = splitShapes.find((s) => s.featureId?.endsWith('.A'));
    expect(pieceA).toBeDefined();
    const aPreMinX = pieceA?.boundingBoxMm.min.x ?? 0;

    // Select piece .A via its bounding-box center snap target and Move +20 mm X
    const pieceACenterWorld = {
      x: ((pieceA?.boundingBoxMm.min.x ?? 0) + (pieceA?.boundingBoxMm.max.x ?? 0)) / 2,
      y: ((pieceA?.boundingBoxMm.min.y ?? 0) + (pieceA?.boundingBoxMm.max.y ?? 0)) / 2,
      z: ((pieceA?.boundingBoxMm.min.z ?? 0) + (pieceA?.boundingBoxMm.max.z ?? 0)) / 2,
    };
    const splitTargets = await harness.queryUniversalSnapTargets();
    const pieceACenter = splitTargets
      .filter((t) => t.kind === 'part-center' && t.screen.visible)
      .sort(
        (a, b) =>
          Math.hypot(
            a.worldMm.x - pieceACenterWorld.x,
            a.worldMm.y - pieceACenterWorld.y,
            a.worldMm.z - pieceACenterWorld.z,
          ) -
          Math.hypot(
            b.worldMm.x - pieceACenterWorld.x,
            b.worldMm.y - pieceACenterWorld.y,
            b.worldMm.z - pieceACenterWorld.z,
          ),
      )[0];
    if (!pieceACenter) throw new Error('Split piece A part-center missing');
    await tapPagePoint(page, driver.kind, await toPagePoint(page, pieceACenter.screen));
    await page.getByTestId('rail-move').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();
    await page.getByTestId('move-x').click();
    await enterNumericValue(page, driver.kind, '20', 'done');
    await page.getByTestId('move-apply').click();
    await expect(page.getByTestId('move-panel')).toHaveCount(0);

    await expect
      .poll(
        async () => {
          const model = (await harness.readHarnessState()).model;
          const updatedA = model?.shapes.find((s) => s.featureId?.endsWith('.A'));
          return updatedA ? Math.round(updatedA.boundingBoxMm.min.x - aPreMinX) : null;
        },
        { timeout: 30_000 },
      )
      .toBe(20);
    await page.getByTestId('view-cube-fit').click();
    await page.waitForTimeout(250);
    await maybeShot(page, 'app-03-param-split-move-desktop.png');
    expect(errors).toEqual([]);
  });

  test('inner-screen touch: preserves Move + Uniform Scale across Parametric Object update without console errors', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'inner-screen-touch',
      'Inner screen crease & touch targets covered on inner-screen-touch.',
    );
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
      timeout: KERNEL_WAIT_MS,
    });

    await generateOrganizerBin(page, harness);

    const targets = await harness.queryUniversalSnapTargets();
    const partCenter = targets.find((t) => t.kind === 'part-center' && t.screen.visible);
    if (!partCenter) throw new Error('inner-screen part-center missing');
    await tapPagePoint(page, driver.kind, await toPagePoint(page, partCenter.screen));

    await page.getByTestId('rail-move').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();
    await page.getByTestId('move-x').click();
    await enterNumericValue(page, driver.kind, '20', 'done');
    await page.getByTestId('move-mode-scale').click();
    await page.getByTestId('move-sx').click();
    await enterNumericValue(page, driver.kind, '1.2', 'done');
    await page.getByTestId('move-apply').click();
    await expect(page.getByTestId('move-panel')).toHaveCount(0);

    await expect
      .poll(
        async () => {
          const s = (await harness.readHarnessState()).model?.shapes[0];
          return s ? Math.round(s.boundingBoxMm.max.z - s.boundingBoxMm.min.z) : null;
        },
        { timeout: 30_000 },
      )
      .toBe(42);

    // Regenerate H = 50 -> scaled height should become 60 and X center stay shifted +20
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-edit-"]').first().click();
    await page.getByTestId('param-addon-field-H').fill('50');
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);

    await expect
      .poll(
        async () => {
          const model = (await harness.readHarnessState()).model;
          if (model?.status !== 'ok' || model.error !== null) return null;
          const s = model.shapes[0];
          return s ? Math.round(s.boundingBoxMm.max.z - s.boundingBoxMm.min.z) : null;
        },
        { timeout: 60_000 },
      )
      .toBe(60);

    const finalBox = (await harness.readHarnessState()).model?.shapes[0]?.boundingBoxMm;
    const centerX = ((finalBox?.min.x ?? 0) + (finalBox?.max.x ?? 0)) / 2;
    expect(Math.round(centerX)).toBe(20);
    await page.getByTestId('view-cube-fit').click();
    await page.waitForTimeout(250);
    await maybeShot(page, 'app-04-param-interop-inner-screen.png');
    expect(errors).toEqual([]);
  });
});
