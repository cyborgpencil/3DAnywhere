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
  const shotDir = process.env['TRANSFORM_ORIGIN_SHOT_DIR'];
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

async function readPivot(page: Page): Promise<{ x: number; y: number; z: number }> {
  const layer = page.getByTestId('move-gizmo-layer');
  const px = Number(await layer.getAttribute('data-pivot-x'));
  const py = Number(await layer.getAttribute('data-pivot-y'));
  const pz = Number(await layer.getAttribute('data-pivot-z'));
  return { x: px, y: py, z: pz };
}

async function setupExtrudedBox(page: Page, testInfo: TestInfo) {
  await gotoApp(page);
  const harness = createHarnessClient(page);
  const driver = await createInputDriver(page, testInfo);
  await harness.waitForSolverReady();
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();

  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -30, dy: -20 });
  await driver.tap({ dx: 90, dy: 60 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-select').click();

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

function findOffsetSnapTarget(
  targets: readonly HarnessUniversalSnapTarget[],
  partCenter: HarnessUniversalSnapTarget,
  minScreenX = 0,
): HarnessUniversalSnapTarget {
  const candidates = targets
    .filter(
      (t) =>
        t.kind === 'edge-midpoint' &&
        t.screen.visible &&
        t.screen.x >= minScreenX &&
        Math.hypot(t.worldMm.x - partCenter.worldMm.x, t.worldMm.y - partCenter.worldMm.y) > 8,
    )
    .sort((a, b) => b.worldMm.z - a.worldMm.z || b.screen.x - a.screen.x);
  const picked = candidates[0];
  if (!picked) throw new Error('Expected visible offset edge-midpoint target');
  return picked;
}

test.describe('Transform Origin / Pivot Point across Move, Rotate, Scale', () => {
  test('picks custom origin with autosnap, rotates & scales around it, moves from it, and resets (desktop)', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-mouse',
      'Desktop workflow with screenshots covered on desktop-mouse.',
    );
    test.setTimeout(240_000);
    const { harness, driver } = await setupExtrudedBox(page, testInfo);
    const targets = await harness.queryUniversalSnapTargets();
    const partCenter = targets.find((t) => t.kind === 'part-center' && t.screen.visible);
    if (!partCenter) throw new Error('part-center target missing');
    const customTarget = findOffsetSnapTarget(targets, partCenter);

    // Select body and open Transform (Move)
    const centerPage = await toPagePoint(page, partCenter.screen);
    await tapPagePoint(page, driver.kind, centerPage);
    await page.getByTestId('rail-move').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();
    await expect(page.getByTestId('move-gizmo-layer')).toBeVisible();

    // Default origin is Selection center
    await expect(page.getByTestId('transform-origin-value')).toHaveText('Selection center');
    await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute(
      'data-origin-custom',
      'false',
    );
    await expect(page.getByTestId('transform-origin-reset')).toBeDisabled();
    const defaultPivot = await readPivot(page);
    expect(
      Math.hypot(defaultPivot.x - partCenter.worldMm.x, defaultPivot.y - partCenter.worldMm.y),
    ).toBeLessThan(1.5);

    // Pick custom origin using Pick Origin + autosnap hover
    await page.getByTestId('transform-origin-pick').click();
    await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute(
      'data-origin-pick-active',
      'true',
    );
    await expect(page.getByTestId('transform-origin-hint')).toBeVisible();

    const snapPage = await toPagePoint(page, customTarget.screen);
    await page.mouse.move(snapPage.x, snapPage.y);
    await expect(page.getByTestId('ref-snap-overlay')).toBeVisible();
    await maybeShot(page, 'app-01-pick-active-desktop.png');

    await tapPagePoint(page, driver.kind, snapPage);
    await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute(
      'data-origin-pick-active',
      'false',
    );
    await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute(
      'data-origin-custom',
      'true',
    );
    await expect(page.getByTestId('transform-origin-value')).toContainText(customTarget.label);
    await expect(page.getByTestId('transform-origin-reset')).toBeEnabled();

    const customPivot = await readPivot(page);
    expect(
      Math.hypot(customPivot.x - customTarget.worldMm.x, customPivot.y - customTarget.worldMm.y),
    ).toBeLessThan(1.5);

    // Tab switch to Rotate preserves custom origin, Rz = 90 rotates around custom origin
    await page.getByTestId('move-mode-rotate').click();
    await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute(
      'data-origin-custom',
      'true',
    );
    await expect(page.getByTestId('transform-origin-value')).toContainText(customTarget.label);
    await page.getByTestId('move-rx').waitFor({ state: 'visible' });
    await page.getByTestId('move-rz').click();
    await enterNumericValue(page, driver.kind, '90', 'done');
    await page.waitForTimeout(150);
    await maybeShot(page, 'app-02-custom-rotate-desktop.png');

    await page.getByTestId('move-apply').click();
    await expect(page.getByTestId('move-panel')).toHaveCount(0);
    await page.waitForTimeout(300);

    const afterRotTargets = await harness.queryUniversalSnapTargets();
    const rotCenter = afterRotTargets.find((t) => t.kind === 'part-center');
    if (!rotCenter) throw new Error('rotated part-center missing');
    const expectedRotX = customTarget.worldMm.x - (partCenter.worldMm.y - customTarget.worldMm.y);
    const expectedRotY = customTarget.worldMm.y + (partCenter.worldMm.x - customTarget.worldMm.x);
    expect(Math.abs(rotCenter.worldMm.x - expectedRotX)).toBeLessThan(2);
    expect(Math.abs(rotCenter.worldMm.y - expectedRotY)).toBeLessThan(2);

    const docAfterRot = await harness.readDocument();
    const compRot = docAfterRot.nodes[docAfterRot.activeComponentId];
    const moveRot =
      compRot?.kind === 'component' ? compRot.features.find((f) => f.kind === 'move') : undefined;
    expect(moveRot?.kind).toBe('move');
    if (moveRot?.kind === 'move') {
      expect(moveRot.pivotMm).toBeDefined();
      expect(Math.abs((moveRot.pivotMm?.x ?? 0) - customTarget.worldMm.x)).toBeLessThan(0.5);
    }

    // Undo and verify Scale 2x around custom origin
    await page.getByTestId('rail-undo').click();
    await page.waitForTimeout(300);

    const preScaleTargets = await harness.queryUniversalSnapTargets();
    const preScaleCenter = preScaleTargets.find(
      (t) => t.kind === 'part-center' && t.screen.visible,
    );
    if (!preScaleCenter) throw new Error('pre-scale part-center missing');
    const preScaleCustom = findOffsetSnapTarget(preScaleTargets, preScaleCenter);
    await tapPagePoint(page, driver.kind, await toPagePoint(page, preScaleCenter.screen));
    await page.getByTestId('rail-scale').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();
    await page.getByTestId('transform-origin-pick').click();
    await tapPagePoint(page, driver.kind, await toPagePoint(page, preScaleCustom.screen));
    await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute(
      'data-origin-custom',
      'true',
    );
    await page.getByTestId('move-sx').click();
    await enterNumericValue(page, driver.kind, '2', 'done');
    await page.waitForTimeout(150);
    await maybeShot(page, 'app-03-custom-scale-desktop.png');
    await page.getByTestId('move-apply').click();
    await expect(page.getByTestId('move-panel')).toHaveCount(0);
    await page.waitForTimeout(300);

    const afterScaleTargets = await harness.queryUniversalSnapTargets();
    const scaleCenter = afterScaleTargets.find((t) => t.kind === 'part-center');
    if (!scaleCenter) throw new Error('scaled part-center missing');
    const expectedScaleX =
      preScaleCustom.worldMm.x + 2 * (preScaleCenter.worldMm.x - preScaleCustom.worldMm.x);
    const expectedScaleY =
      preScaleCustom.worldMm.y + 2 * (preScaleCenter.worldMm.y - preScaleCustom.worldMm.y);
    expect(Math.abs(scaleCenter.worldMm.x - expectedScaleX)).toBeLessThan(2);
    expect(Math.abs(scaleCenter.worldMm.y - expectedScaleY)).toBeLessThan(2);

    // Undo and verify Move anchors gizmo at custom origin + Reset returns to Selection center
    await page.getByTestId('rail-undo').click();
    await page.waitForTimeout(300);
    const preMoveTargets = await harness.queryUniversalSnapTargets();
    const preMoveCenter = preMoveTargets.find((t) => t.kind === 'part-center' && t.screen.visible);
    if (!preMoveCenter) throw new Error('pre-move part-center missing');
    const preMoveCustom = findOffsetSnapTarget(preMoveTargets, preMoveCenter);
    await tapPagePoint(page, driver.kind, await toPagePoint(page, preMoveCenter.screen));
    await page.getByTestId('rail-move').click();
    await page.getByTestId('transform-origin-pick').click();
    await tapPagePoint(page, driver.kind, await toPagePoint(page, preMoveCustom.screen));
    const anchoredPivot = await readPivot(page);
    expect(Math.abs(anchoredPivot.x - preMoveCustom.worldMm.x)).toBeLessThan(1.5);

    await page.getByTestId('transform-origin-reset').click();
    await expect(page.getByTestId('transform-origin-value')).toHaveText('Selection center');
    await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute(
      'data-origin-custom',
      'false',
    );
    const resetPivot = await readPivot(page);
    expect(Math.abs(resetPivot.x - preMoveCenter.worldMm.x)).toBeLessThan(1.5);
    expect(Math.abs(resetPivot.y - preMoveCenter.worldMm.y)).toBeLessThan(1.5);
  });

  test('fits Transform Origin controls left of the fold with >= 44 px touch targets on inner screen', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'inner-screen-touch',
      'Inner screen crease & >= 44 px targets covered on inner-screen-touch.',
    );
    test.setTimeout(240_000);
    const { harness, driver } = await setupExtrudedBox(page, testInfo);
    const targets = await harness.queryUniversalSnapTargets();
    const partCenter = targets.find((t) => t.kind === 'part-center' && t.screen.visible);
    if (!partCenter) throw new Error('part-center target missing');

    await tapPagePoint(page, driver.kind, await toPagePoint(page, partCenter.screen));
    await page.getByTestId('rail-rotate').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();

    const panelBox = await page.getByTestId('move-panel').boundingBox();
    const pickBox = await page.getByTestId('transform-origin-pick').boundingBox();
    const resetBox = await page.getByTestId('transform-origin-reset').boundingBox();
    if (!panelBox || !pickBox || !resetBox) throw new Error('Transform panel boxes missing');
    expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(376);
    expect(pickBox.height).toBeGreaterThanOrEqual(44);
    expect(resetBox.height).toBeGreaterThanOrEqual(44);

    const customTarget = findOffsetSnapTarget(
      targets,
      partCenter,
      panelBox.x + panelBox.width + 12,
    );

    await page.getByTestId('transform-origin-pick').tap();
    await tapPagePoint(page, driver.kind, await toPagePoint(page, customTarget.screen));
    await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute(
      'data-origin-custom',
      'true',
    );
    await page.getByTestId('move-rz').tap();
    await enterNumericValue(page, driver.kind, '45', 'done');
    await page.waitForTimeout(150);
    await maybeShot(page, 'app-04-inner-screen.png');
  });
});
