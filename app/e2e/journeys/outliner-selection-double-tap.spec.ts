import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { BodyNode } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  gotoApp,
  type HarnessClient,
  type HarnessSnapshot,
  type InputDriver,
} from '../drivers';

const KERNEL_WAIT_MS = 60_000;
const SHOT_DIR = process.env.OUTLINER_DT_SHOT_DIR ?? '';

type Vec3 = { readonly x: number; readonly y: number; readonly z: number };

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function expectShapeCount(harness: HarnessClient, count: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        return model?.status === 'ok' ? model.shapes.length : -1;
      },
      { timeout: 60_000 },
    )
    .toBe(count);
}

async function waitForCameraSettled(harness: HarnessClient): Promise<HarnessSnapshot['camera']> {
  await expect
    .poll(async () => (await harness.readHarnessState()).cameraAnimating ?? false, {
      timeout: 15_000,
    })
    .toBe(false);
  return (await harness.readHarnessState()).camera;
}

function bboxCenter(box: { readonly min: Vec3; readonly max: Vec3 }): Vec3 {
  return {
    x: (box.min.x + box.max.x) / 2,
    y: (box.min.y + box.max.y) / 2,
    z: (box.min.z + box.max.z) / 2,
  };
}

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

async function createTwoAsymmetricBodiesInFolder(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
): Promise<{
  readonly bodyA: BodyNode;
  readonly bodyB: BodyNode;
  readonly folderId: string;
  readonly centerA: Vec3;
  readonly centerB: Vec3;
  readonly avgCenter: Vec3;
  readonly unionCenter: Vec3;
}> {
  // Large wide box (clear of inner-screen ToolPopup x<340, y<370 and rails)
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -20, dy: -60 });
  await driver.tap({ dx: 120, dy: 60 });
  await page.getByTestId('tool-popup-apply').click();
  await expect(page.getByTestId('tool-popup')).toHaveCount(0);
  await expect
    .poll(async () => {
      const doc = await harness.readDocument();
      const sk = doc.activeSketchId ? doc.nodes[doc.activeSketchId] : undefined;
      return sk?.kind === 'sketch' ? Object.keys(sk.entities).length : 0;
    })
    .toBeGreaterThan(0);
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expectShapeCount(harness, 1);

  // Small distant box offset far in bottom-left on a second sketch (>=40 px so grid snap cannot collapse)
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-sketch').click();
  await page.getByTestId('rail-new-sketch').click();
  await page.getByTestId('new-sketch-plane-xy').click();
  await expect(page.getByTestId('rail-tool-sketch.rect')).toBeVisible();
  await waitForCameraSettled(harness);
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await page.waitForTimeout(100);
  await driver.hover({ dx: -180, dy: 100 });
  await driver.tap({ dx: -180, dy: 100 });
  await page.waitForTimeout(50);
  await driver.hover({ dx: -140, dy: 140 });
  await driver.tap({ dx: -140, dy: 140 });
  await page.getByTestId('tool-popup-apply').click();
  await expect(page.getByTestId('tool-popup')).toHaveCount(0);
  await expect
    .poll(async () => {
      const doc = await harness.readDocument();
      const sk = doc.activeSketchId ? doc.nodes[doc.activeSketchId] : undefined;
      return sk?.kind === 'sketch' ? Object.keys(sk.entities).length : 0;
    })
    .toBeGreaterThan(0);
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await page.getByTestId('extrude-op-new').click();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expectShapeCount(harness, 2);

  // Open Outliner, create a folder group, and move both bodies into it.
  await page.getByTestId('rail-pull-right').click();
  await expect(page.getByTestId('outliner-panel')).toBeVisible();
  await page.getByTestId('outliner-add-folder').click();

  const doc = await harness.readDocument();
  const bodies = Object.values(doc.nodes).filter((n): n is BodyNode => n.kind === 'body');
  const folder = Object.values(doc.nodes).find((n) => n.kind === 'folder' && n.role !== 'images');
  expect(bodies).toHaveLength(2);
  expect(folder).toBeTruthy();
  if (bodies.length < 2 || !folder) throw new Error('Expected 2 bodies and folder');

  const [bodyA, bodyB] = bodies;
  if (!bodyA || !bodyB) throw new Error('Expected 2 bodies');

  for (const body of [bodyA, bodyB]) {
    await page.getByTestId(`outliner-more-${body.id}`).click();
    await page.getByTestId(`outliner-move-to-${body.id}-${folder.id}`).click();
  }

  const shapes = (await harness.readHarnessState()).model?.shapes ?? [];
  const shapeA = shapes.find((s) => s.featureId === bodyA.sourceFeatureId);
  const shapeB = shapes.find((s) => s.featureId === bodyB.sourceFeatureId);
  if (!shapeA || !shapeB) throw new Error('Expected bounding boxes for both extruded bodies');

  const centerA = bboxCenter(shapeA.boundingBoxMm);
  const centerB = bboxCenter(shapeB.boundingBoxMm);
  const avgCenter: Vec3 = {
    x: (centerA.x + centerB.x) / 2,
    y: (centerA.y + centerB.y) / 2,
    z: (centerA.z + centerB.z) / 2,
  };
  const unionCenter = bboxCenter({
    min: {
      x: Math.min(shapeA.boundingBoxMm.min.x, shapeB.boundingBoxMm.min.x),
      y: Math.min(shapeA.boundingBoxMm.min.y, shapeB.boundingBoxMm.min.y),
      z: Math.min(shapeA.boundingBoxMm.min.z, shapeB.boundingBoxMm.min.z),
    },
    max: {
      x: Math.max(shapeA.boundingBoxMm.max.x, shapeB.boundingBoxMm.max.x),
      y: Math.max(shapeA.boundingBoxMm.max.y, shapeB.boundingBoxMm.max.y),
      z: Math.max(shapeA.boundingBoxMm.max.z, shapeB.boundingBoxMm.max.z),
    },
  });

  // Ensure geometry choice actually separates average-of-centers from union bbox center.
  expect(dist3(avgCenter, unionCenter)).toBeGreaterThan(2);

  return { bodyA, bodyB, folderId: folder.id, centerA, centerB, avgCenter, unionCenter };
}

test.describe('Outliner selection orange outline, hidden ghost, and double-tap Look at', () => {
  test('desktop: group selects all, hidden ghost persists with no timer, empty clear, unhide promote, double-tap Look at avg center', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(120_000);
    await gotoApp(page);
    page.setDefaultTimeout(15_000);
    if (SHOT_DIR.length > 0) mkdirSync(SHOT_DIR, { recursive: true });
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    const { bodyA, bodyB, folderId, centerA, avgCenter, unionCenter } =
      await createTwoAsymmetricBodiesInFolder(page, driver, harness);

    const worldCanvas = page.getByTestId('world-view-canvas');

    // 1. Single click group selects all objects inside it and renders orange outlines.
    await page.getByTestId(`outliner-name-${folderId}`).click();
    await expect(page.getByTestId(`outliner-row-${bodyA.id}`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    await expect(page.getByTestId(`outliner-row-${bodyB.id}`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    await expect(worldCanvas).toHaveAttribute('data-selected-body-outlines', '2');
    await expect(worldCanvas).toHaveAttribute('data-ghost-outlines', '0');

    if (SHOT_DIR.length > 0) {
      await page.screenshot({ path: `${SHOT_DIR}/app-01-orange-outline-desktop.png` });
    }

    // 2. Hide Body B via eye, then select Body B directly: stays hidden, shows persistent ghost outline (no timer).
    await page.getByTestId(`outliner-vis-${bodyB.id}`).click();
    await expect(page.getByTestId(`outliner-vis-${bodyB.id}`)).toHaveAttribute(
      'data-visible',
      'false',
    );
    await expect(worldCanvas).toHaveAttribute('data-solid-count', '1');

    await page.getByTestId(`outliner-name-${bodyB.id}`).click();
    await expect(page.getByTestId(`outliner-vis-${bodyB.id}`)).toHaveAttribute(
      'data-visible',
      'false',
    );
    await expect(worldCanvas).toHaveAttribute('data-solid-count', '1');
    await expect(worldCanvas).toHaveAttribute('data-ghost-outlines', '1');
    await expect(page.getByTestId(`outliner-row-${bodyB.id}`)).toHaveAttribute(
      'data-ghost-outlined',
      'true',
    );
    await expect(page.getByTestId(`outliner-ghost-tag-${bodyB.id}`)).toBeVisible();

    // Wait 1250 ms to verify no auto-fade timer dismisses the ghost outline.
    await page.waitForTimeout(1250);
    await expect(worldCanvas).toHaveAttribute('data-ghost-outlines', '1');

    if (SHOT_DIR.length > 0) {
      await page.screenshot({ path: `${SHOT_DIR}/app-02-hidden-ghost-desktop.png` });
    }

    // 3. Selecting another object clears the hidden ghost outline; re-selecting restores it; empty viewport click clears it.
    await page.getByTestId(`outliner-name-${bodyA.id}`).click();
    await expect(worldCanvas).toHaveAttribute('data-ghost-outlines', '0');
    await expect(worldCanvas).toHaveAttribute('data-selected-body-outlines', '1');

    await page.getByTestId(`outliner-name-${bodyB.id}`).click();
    await expect(worldCanvas).toHaveAttribute('data-ghost-outlines', '1');
    await page.mouse.click(180, 140);
    await expect(worldCanvas).toHaveAttribute('data-ghost-outlines', '0');
    await expect(page.getByTestId(`outliner-row-${bodyB.id}`)).toHaveAttribute(
      'data-selected',
      'false',
    );

    // 4. Re-select hidden Body B -> mixed group shows 1 visible orange outline + 1 hidden ghost outline.
    await page.getByTestId(`outliner-name-${folderId}`).click();
    await expect(worldCanvas).toHaveAttribute('data-selected-body-outlines', '1');
    await expect(worldCanvas).toHaveAttribute('data-ghost-outlines', '1');

    // 5. Unhide Body B while selected promotes ghost outline into normal visible orange outline.
    await page.getByTestId(`outliner-vis-${bodyB.id}`).click();
    await expect(page.getByTestId(`outliner-vis-${bodyB.id}`)).toHaveAttribute(
      'data-visible',
      'true',
    );
    await expect(worldCanvas).toHaveAttribute('data-solid-count', '2');
    await expect(worldCanvas).toHaveAttribute('data-ghost-outlines', '0');
    await expect(worldCanvas).toHaveAttribute('data-selected-body-outlines', '2');

    // 6. Double-click single Body A -> Look at aims camera target at Body A bbox center.
    await page.getByTestId(`outliner-name-${bodyA.id}`).dblclick();
    const camSingle = await waitForCameraSettled(harness);
    expect(dist3(camSingle.target, centerA)).toBeLessThan(2);

    // 7. Double-click Group -> Look at aims camera target at arithmetic mean of individual bbox centers (not union bbox center).
    await page.getByTestId(`outliner-name-${folderId}`).dblclick();
    const camGroup = await waitForCameraSettled(harness);
    expect(dist3(camGroup.target, avgCenter)).toBeLessThan(2);
    expect(dist3(camGroup.target, avgCenter)).toBeLessThan(dist3(camGroup.target, unionCenter));

    // Ctrl+click multi-select both bodies and double-click Body A preserving multi-select + Look at average center.
    await page.getByTestId(`outliner-name-${bodyA.id}`).click();
    await page.getByTestId(`outliner-name-${bodyB.id}`).click({ modifiers: ['Control'] });
    await expect(worldCanvas).toHaveAttribute('data-selected-body-outlines', '2');
    await page.getByTestId(`outliner-name-${bodyA.id}`).dblclick();
    await expect(page.getByTestId(`outliner-row-${bodyA.id}`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    await expect(page.getByTestId(`outliner-row-${bodyB.id}`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    const camMulti = await waitForCameraSettled(harness);
    expect(dist3(camMulti.target, avgCenter)).toBeLessThan(2);

    if (SHOT_DIR.length > 0) {
      await page.screenshot({ path: `${SHOT_DIR}/app-03-double-tap-lookat-desktop.png` });
    }
  });

  test('inner-screen: crease-safe Outliner orange selection, persistent hidden ghost, and touch double-tap Look at', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(120_000);
    await gotoApp(page);
    page.setDefaultTimeout(15_000);
    if (SHOT_DIR.length > 0) mkdirSync(SHOT_DIR, { recursive: true });
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    const { bodyA, bodyB, folderId, avgCenter, unionCenter } =
      await createTwoAsymmetricBodiesInFolder(page, driver, harness);

    const panel = page.getByTestId('outliner-panel');
    const panelBox = await panel.boundingBox();
    expect(panelBox).not.toBeNull();
    if (panelBox) {
      expect(panelBox.x).toBeGreaterThanOrEqual(380);
    }

    const rowHeightBox = await page.getByTestId(`outliner-row-${bodyA.id}`).boundingBox();
    expect(rowHeightBox?.height ?? 0).toBeGreaterThanOrEqual(42);

    const worldCanvas = page.getByTestId('world-view-canvas');

    // Hide Body B via eye, select it by tap -> hidden ghost persists without timer.
    await page.getByTestId(`outliner-vis-${bodyB.id}`).click();
    await expect(worldCanvas).toHaveAttribute('data-solid-count', '1');
    await page.getByTestId(`outliner-name-${bodyB.id}`).click();
    await expect(worldCanvas).toHaveAttribute('data-ghost-outlines', '1');
    await expect(page.getByTestId(`outliner-row-${bodyB.id}`)).toHaveAttribute(
      'data-ghost-outlined',
      'true',
    );
    await page.waitForTimeout(1200);
    await expect(worldCanvas).toHaveAttribute('data-ghost-outlines', '1');

    // Tap Group -> outlines visible Body A and ghost-outlines hidden Body B together.
    await page.getByTestId(`outliner-name-${folderId}`).click();
    await expect(worldCanvas).toHaveAttribute('data-selected-body-outlines', '1');
    await expect(worldCanvas).toHaveAttribute('data-ghost-outlines', '1');

    // Rapid double-tap Group row (real touch tap) -> Look at aims at average of individual bbox centers.
    const folderBtn = page.getByTestId(`outliner-name-${folderId}`);
    await folderBtn.tap();
    await page.waitForTimeout(90);
    await folderBtn.tap();
    const camGroup = await waitForCameraSettled(harness);
    expect(dist3(camGroup.target, avgCenter)).toBeLessThan(2);
    expect(dist3(camGroup.target, avgCenter)).toBeLessThan(dist3(camGroup.target, unionCenter));

    if (SHOT_DIR.length > 0) {
      await page.screenshot({ path: `${SHOT_DIR}/app-04-inner-screen.png` });
    }
  });
});
