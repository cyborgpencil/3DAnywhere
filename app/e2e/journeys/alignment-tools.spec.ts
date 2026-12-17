import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { ProjectDocument, SketchNode, Vec3Mm } from '@3da/core';
import { projectWorldToScreen } from '@3da/render';
import { createHarnessClient, createInputDriver, gotoApp, type InputDriver } from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';
import { closeSelectOptions, pickSelectMode, selectOption } from '../drivers/selectOptions';

type HarnessClient = ReturnType<typeof createHarnessClient>;

const KERNEL_WAIT_MS = 480_000;

type BoxBounds2D = {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
};

function sketchRectBounds(doc: ProjectDocument, sketchIndex: number): BoxBounds2D {
  const sketches = Object.values(doc.nodes).filter((n): n is SketchNode => n.kind === 'sketch');
  const sketch = sketches[sketchIndex];
  if (!sketch) throw new Error(`Missing sketch index ${String(sketchIndex)}`);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind !== 'point') continue;
    if (ent.xMm < minX) minX = ent.xMm;
    if (ent.xMm > maxX) maxX = ent.xMm;
    if (ent.yMm < minY) minY = ent.yMm;
    if (ent.yMm > maxY) maxY = ent.yMm;
  }
  return { minX, maxX, minY, maxY };
}

async function tapWorldPoint(
  page: Page,
  harness: HarnessClient,
  testInfo: TestInfo,
  ptMm: Vec3Mm,
): Promise<void> {
  const cam = await settledCamera(() => harness.readHarnessState());
  const box = await page.getByTestId('world-view-canvas').boundingBox();
  if (!box) throw new Error('Missing world-view-canvas');
  const scr = projectWorldToScreen(ptMm, cam, { width: box.width, height: box.height });
  if (!scr.visible) throw new Error('Target world point is off-screen');
  const x = box.x + scr.x;
  const y = box.y + scr.y;
  if (testInfo.project.name === 'inner-screen-touch') {
    await page.touchscreen.tap(x, y);
  } else {
    await page.mouse.click(x, y);
  }
}

async function drawRectAndExtrude(args: {
  readonly page: Page;
  readonly driver: InputDriver;
  readonly harness: HarnessClient;
  readonly p1: { readonly dx: number; readonly dy: number };
  readonly p2: { readonly dx: number; readonly dy: number };
  readonly newBody: boolean;
  readonly addNewSketchFirst: boolean;
}): Promise<void> {
  const { page, driver, harness, p1, p2, newBody, addNewSketchFirst } = args;
  if (addNewSketchFirst) {
    await page.getByTestId('bottom-tab-add').click();
    await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
    await page.getByTestId('new-sketch-plane-xy').click();
    await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
  }
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap(p1);
  await driver.tap(p2);
  await page.getByTestId('tool-popup-apply').click();

  await harness.startKernel();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });

  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  if (newBody) {
    await page.getByTestId('extrude-op-new').click();
  }
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

function moveFeatureCount(doc: ProjectDocument): number {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return 0;
  return comp.features.filter((f) => f.kind === 'move').length;
}

async function setupTwoBoxes(
  page: Page,
  harness: HarnessClient,
  driver: InputDriver,
): Promise<{ readonly box1: BoxBounds2D; readonly box2: BoxBounds2D }> {
  await harness.waitForSolverReady();
  await harness.reset({ deterministicIds: true, withActiveSketch: true });

  await drawRectAndExtrude({
    page,
    driver,
    harness,
    p1: { dx: -140, dy: -50 },
    p2: { dx: -60, dy: 30 },
    newBody: false,
    addNewSketchFirst: false,
  });

  await expect(page.getByTestId('rail-align')).toBeDisabled();

  await drawRectAndExtrude({
    page,
    driver,
    harness,
    p1: { dx: 60, dy: -30 },
    p2: { dx: 150, dy: 50 },
    newBody: true,
    addNewSketchFirst: true,
  });

  await expect(page.getByTestId('rail-align')).toBeEnabled();
  const doc = await harness.readDocument();
  return { box1: sketchRectBounds(doc, 0), box2: sketchRectBounds(doc, 1) };
}

async function assertInnerFoldAndTargets(page: Page): Promise<void> {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('Missing viewport');
  const panelBox = await page.getByTestId('align-panel').boundingBox();
  if (!panelBox) throw new Error('Missing align-panel');
  expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(viewport.width / 2 - 8);
  for (const id of [
    'align-slot-from',
    'align-slot-to',
    'align-help-toggle',
    'align-apply',
    'align-cancel',
  ]) {
    const b = await page.getByTestId(id).boundingBox();
    expect(b?.height ?? 0).toBeGreaterThanOrEqual(43);
  }
}

test.describe('Right Rail Alignment Tools (desktop + inner screen)', () => {
  test.setTimeout(120_000);

  test('Edge-to-Edge, same-body hint, unit-synced Offset, Face-to-Face, Body-to-Body, ghost, and 1-step Undo', async ({
    page,
  }, testInfo) => {
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    await gotoApp(page);

    const { box1, box2 } = await setupTwoBoxes(page, harness, driver);
    const body1BottomEdge: Vec3Mm = { x: (box1.minX + box1.maxX) * 0.5, y: box1.maxY, z: 0 };
    const body1TopFace: Vec3Mm = {
      x: (box1.minX + box1.maxX) * 0.5,
      y: (box1.minY + box1.maxY) * 0.5,
      z: 10,
    };
    const body2BottomEdge: Vec3Mm = { x: (box2.minX + box2.maxX) * 0.5, y: box2.maxY, z: 0 };
    const body2TopFace: Vec3Mm = {
      x: (box2.minX + box2.maxX) * 0.5,
      y: (box2.minY + box2.maxY) * 0.5,
      z: 10,
    };

    // 1. Open Align first (From -> To interactive pick) + verify same-body guard.
    await page.getByTestId('rail-align').click();
    await expect(page.getByTestId('align-panel')).toBeVisible();
    if (testInfo.project.name === 'inner-screen-touch') {
      await assertInnerFoldAndTargets(page);
    }

    await tapWorldPoint(page, harness, testInfo, body1BottomEdge);
    await tapWorldPoint(page, harness, testInfo, body1TopFace);
    await expect(page.getByTestId('align-same-body-hint')).toBeVisible();

    await tapWorldPoint(page, harness, testInfo, body2BottomEdge);
    await expect(page.getByTestId('align-same-body-hint')).toHaveCount(0);
    await expect(page.getByTestId('align-mode-badge')).toHaveText('Edge to Edge');
    await expect(page.getByTestId('align-guide-overlay')).toBeVisible();
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-tool-preview', 'add');
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-tool-preview-extent',
      /.+/,
    );

    // Toggle Match angle, Flip direction, then back to Keep rotation.
    await page.getByTestId('align-edge-match-angle').click();
    await page.getByTestId('align-flip').click();
    await page.getByTestId('align-edge-keep-rot').click();

    // Live mm | in sync for Offset.
    await page.getByTestId('align-offset-input').fill('25.4');
    await expect(page.getByTestId('align-offset-unit')).toHaveText('mm');
    await page.getByTestId('rail-units-toggle').click();
    await expect(page.getByTestId('align-offset-unit')).toHaveText('in');
    await expect(page.getByTestId('align-offset-input')).toHaveValue('1');
    await page.getByTestId('rail-units-toggle').click();
    await page.getByTestId('align-offset-input').fill('0');

    // Apply Edge-to-Edge align, verify Move feature committed, then single-step Undo.
    await page.getByTestId('align-apply').click();
    await expect(page.getByTestId('align-panel')).toHaveCount(0);
    expect(moveFeatureCount(await harness.readDocument())).toBe(1);

    await page.getByTestId('rail-undo').click();
    expect(moveFeatureCount(await harness.readDocument())).toBe(0);

    // 2. Face-to-Face Mate vs Flush + Cancel clears ghost.
    await page.getByTestId('rail-align').click();
    await tapWorldPoint(page, harness, testInfo, body1TopFace);
    await tapWorldPoint(page, harness, testInfo, body2TopFace);
    await expect(page.getByTestId('align-mode-badge')).toHaveText('Face to Face');
    await page.getByTestId('align-face-flush').click();
    await page.getByTestId('align-face-mate').click();
    await page.getByTestId('align-cancel').click();
    await expect(page.getByTestId('align-panel')).toHaveCount(0);

    // 3. Pre-select 2 bodies in Body mode -> click Align -> Body to Body X Left + Apply + Undo.
    await pickSelectMode(page, 'body');
    await tapWorldPoint(page, harness, testInfo, body1TopFace);
    if (testInfo.project.name === 'desktop-mouse') {
      await page.keyboard.down('Shift');
      await tapWorldPoint(page, harness, testInfo, body2TopFace);
      await page.keyboard.up('Shift');
    } else {
      await (await selectOption(page, 'select-multi')).click();
      await closeSelectOptions(page);
      await tapWorldPoint(page, harness, testInfo, body2TopFace);
    }
    await page.getByTestId('rail-align').click();
    await expect(page.getByTestId('align-mode-badge')).toHaveText('Body to Body');
    await page.getByTestId('align-body-x-min').click();
    await expect(page.getByTestId('align-guide-overlay')).toBeVisible();
    await page.getByTestId('align-apply').click();
    await expect(page.getByTestId('align-panel')).toHaveCount(0);
    expect(moveFeatureCount(await harness.readDocument())).toBe(1);

    await page.getByTestId('rail-undo').click();
    expect(moveFeatureCount(await harness.readDocument())).toBe(0);
    await driver.dispose();
  });
});
