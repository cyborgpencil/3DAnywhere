import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import { projectWorldToScreen } from '@3da/render';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  type HarnessClient,
  gotoApp,
} from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

const KERNEL_WAIT_MS = 480_000;

type Box3 = {
  readonly min: { readonly x: number; readonly y: number; readonly z: number };
  readonly max: { readonly x: number; readonly y: number; readonly z: number };
};

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

function componentFeatures(doc: ProjectDocument) {
  const comp = doc.nodes[doc.activeComponentId];
  return comp?.kind === 'component' ? comp.features : [];
}

async function applyExtrudeAndClose(page: Page): Promise<void> {
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

async function extrudeInitialBox(
  page: Page,
  harness: HarnessClient,
  testInfo: TestInfo,
): Promise<void> {
  const driver = await createInputDriver(page, testInfo);
  try {
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -60, dy: 40 });
    await driver.tap({ dx: 60, dy: -40 });
    await page.getByTestId('tool-popup-apply').click();

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await waitForKernel(page);
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    await applyExtrudeAndClose(page);
    await expect
      .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
        timeout: 60_000,
      })
      .toBe(1);
  } finally {
    await driver.dispose();
  }
}

async function projectSolidPoint(
  page: Page,
  harness: HarnessClient,
  pointPick: (box: Box3) => { readonly x: number; readonly y: number; readonly z: number },
): Promise<{ readonly x: number; readonly y: number }> {
  const snap = await harness.readHarnessState();
  const shape = snap.model?.shapes[0];
  const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
  if (!shape || !canvasBox) throw new Error('missing extruded shape or world-view-canvas');
  const screen = projectWorldToScreen(pointPick(shape.boundingBoxMm), snap.camera, {
    width: canvasBox.width,
    height: canvasBox.height,
  });
  return { x: canvasBox.x + screen.x, y: canvasBox.y + screen.y };
}

async function verifyFilletCreateAndUndo(
  page: Page,
  harness: HarnessClient,
  baseVolume: number,
): Promise<string> {
  const canvas = page.getByTestId('world-view-canvas');
  await page.keyboard.press('Shift+F');
  await settledCamera(() => harness.readHarnessState());
  await expect(page.getByTestId('fillet-panel')).toBeVisible();
  await expect(page.getByTestId('fillet-apply')).toBeDisabled();
  await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
  await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '0');

  const edgePt = await projectSolidPoint(page, harness, (b) => ({
    x: b.max.x,
    y: (b.min.y + b.max.y) / 2,
    z: b.max.z,
  }));
  await page.mouse.click(edgePt.x, edgePt.y);
  await expect(page.getByTestId('fillet-apply')).toBeEnabled();
  await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
  await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '1', { timeout: 60_000 });
  await expect(canvas).toHaveAttribute('data-solid-count', '1');

  await page.getByTestId('fillet-radius').click();
  await enterNumericValue(page, 'mouse', 2, 'done');
  await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
  await expect(page.getByTestId('fillet-apply')).toBeEnabled();
  await page.getByTestId('fillet-apply').click();

  await expect(page.getByTestId('fillet-panel')).toHaveCount(0);
  await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('rail-part-fillet')).toHaveAttribute('aria-pressed', 'false');
  await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
  await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '0');

  await page.getByTestId('rail-features').click();
  await expect(page.getByTestId('timeline-strip')).toContainText('Fillet 1');
  await expect
    .poll(async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0, {
      timeout: 60_000,
    })
    .toBeLessThan(baseVolume);

  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('timeline-strip')).not.toContainText('Fillet 1');
  await page.keyboard.press('Control+y');
  await expect(page.getByTestId('timeline-strip')).toContainText('Fillet 1');
  const features = componentFeatures(await harness.readDocument());
  return features.find((f) => f.kind === 'fillet')?.id ?? '';
}

async function verifyFilletDoubleClickReEdit(
  page: Page,
  harness: HarnessClient,
  filletId: string,
): Promise<void> {
  const canvas = page.getByTestId('world-view-canvas');
  await page.getByTestId(`timeline-item-${filletId}`).dblclick();
  await expect(page.getByTestId('fillet-panel')).toBeVisible();
  await expect(page.getByTestId('fillet-radius')).toContainText('2.00');
  await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('fillet-panel')).toHaveCount(0);
  await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
  await page.getByTestId('rail-features').click();

  // Double-clicking the filleted body in the 3D view while Select is active reopens Fillet 1.
  await page.getByTestId('view-cube-fit').click();
  await settledCamera(() => harness.readHarnessState());
  const topCenter = await projectSolidPoint(page, harness, (b) => ({
    x: (b.min.x + b.max.x) / 2,
    y: (b.min.y + b.max.y) / 2,
    z: b.max.z,
  }));
  await page.mouse.move(topCenter.x, topCenter.y);
  await expect(canvas).toHaveAttribute('data-hover-kind', 'body');
  await page.mouse.dblclick(topCenter.x, topCenter.y);
  await expect(page.getByTestId('fillet-panel')).toBeVisible();
  await expect(page.getByTestId('fillet-radius')).toContainText('2.00');
  await page.getByTestId('fillet-radius').click();
  await enterNumericValue(page, 'mouse', 1.5, 'apply');
  await expect(page.getByTestId('fillet-panel')).toHaveCount(0);
  await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
  await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
  await page.keyboard.press('Control+z');
  await expect
    .poll(async () => {
      const f = componentFeatures(await harness.readDocument()).find(
        (item) => item.id === filletId,
      );
      return f?.kind === 'fillet' ? f.radiusMm : 0;
    })
    .toBe(2);
}

async function verifyChamferEscApplyAndBodyReEdit(
  page: Page,
  harness: HarnessClient,
): Promise<void> {
  const canvas = page.getByTestId('world-view-canvas');
  await page.keyboard.press('Shift+C');
  await settledCamera(() => harness.readHarnessState());
  await expect(page.getByTestId('fillet-panel')).toBeVisible();
  const edgePt = await projectSolidPoint(page, harness, (b) => ({
    x: b.min.x,
    y: (b.min.y + b.max.y) / 2,
    z: b.max.z,
  }));
  await page.mouse.click(edgePt.x, edgePt.y);
  await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('fillet-panel')).toHaveCount(0);
  await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
  await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '0');
  expect(componentFeatures(await harness.readDocument())).toHaveLength(2);

  await page.keyboard.press('Shift+C');
  await settledCamera(() => harness.readHarnessState());
  await expect(page.getByTestId('fillet-panel')).toBeVisible();
  await page.mouse.click(edgePt.x, edgePt.y);
  await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
  await page.getByTestId('fillet-apply').click();

  await expect(page.getByTestId('fillet-panel')).toHaveCount(0);
  await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('rail-part-chamfer')).toHaveAttribute('aria-pressed', 'false');
  await expect(canvas).toHaveAttribute('data-tool-preview', 'none');

  await page.getByTestId('rail-features').click();
  await expect(page.getByTestId('timeline-strip')).toContainText('Chamfer 1');
  await page.getByTestId('rail-features').click();

  // Double-clicking the chamfered body in the 3D view reopens Chamfer 1 with stored distance.
  const topCenter = await projectSolidPoint(page, harness, (b) => ({
    x: (b.min.x + b.max.x) / 2,
    y: (b.min.y + b.max.y) / 2,
    z: b.max.z,
  }));
  await page.mouse.dblclick(topCenter.x, topCenter.y);
  await expect(page.getByTestId('fillet-panel')).toBeVisible();
  await expect(page.getByTestId('fillet-distance')).toContainText('3.00');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('fillet-panel')).toHaveCount(0);
}

test.describe('Fillet and Chamfer desktop journey', () => {
  test('panel v2: see-through preview, OK applies & selects Select, Esc discards, undo/redo, and double-click re-edit', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(540_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    await extrudeInitialBox(page, harness, testInfo);
    const baseVolume = (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0;

    await expect(page.getByTestId('rail-part-fillet')).toBeEnabled();
    await expect(page.getByTestId('rail-part-chamfer')).toBeEnabled();
    await page.getByTestId('view-cube-fit').click();
    await settledCamera(() => harness.readHarnessState());

    const filletId = await verifyFilletCreateAndUndo(page, harness, baseVolume);
    await verifyFilletDoubleClickReEdit(page, harness, filletId);
    await verifyChamferEscApplyAndBodyReEdit(page, harness);
  });
});
