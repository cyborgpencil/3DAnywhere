import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument, SplitFeature } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  type HarnessClient,
  type InputDriver,
  gotoApp,
} from '../drivers';
import { pickSelectMode } from '../drivers/selectOptions';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

function splitRows(doc: ProjectDocument): SplitFeature[] {
  const comp = doc.nodes[doc.activeComponentId];
  const features = comp?.kind === 'component' ? comp.features : [];
  return features.filter((f): f is SplitFeature => f.kind === 'split');
}

async function expectShapeCountAndSum(
  harness: HarnessClient,
  count: number,
  totalVol: number,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status !== 'ok' || model.shapes.length !== count) return false;
        const sum = model.shapes.reduce((acc, s) => acc + s.volumeMm3, 0);
        return Math.abs(sum - totalVol) < 2;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
}

async function openSplit(page: Page, driver: InputDriver): Promise<void> {
  if (driver.kind === 'mouse') {
    await page.keyboard.press('x');
  } else {
    await page.getByTestId('rail-part-split').click();
  }
  await expect(page.getByTestId('split-panel')).toBeVisible();
}

async function applyExtrudeAndClose(page: Page): Promise<void> {
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

async function drawAndExtrudeRect(
  page: Page,
  driver: InputDriver,
  p1: { readonly dx: number; readonly dy: number },
  p2: { readonly dx: number; readonly dy: number },
  createNewBody = false,
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap(p1);
  await driver.tap(p2);
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  if (createNewBody) {
    await expect(page.getByTestId('extrude-panel')).toBeVisible();
    await page.getByTestId('extrude-op-new').click();
  }
  await applyExtrudeAndClose(page);
}

async function sortedVolumes(harness: HarnessClient): Promise<number[]> {
  return ((await harness.readHarnessState()).model?.shapes ?? [])
    .map((s) => Math.round(s.volumeMm3))
    .sort((a, b) => a - b);
}

async function clickTopFaceForSplit(page: Page): Promise<void> {
  const box = await page.getByTestId('world-view-canvas').boundingBox();
  if (!box) throw new Error('world-view-canvas missing boundingBox');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 - 25);
}

test.describe('split body journey', () => {
  test('splits an extruded box by YZ + offset into two bodies in Outliner and undoes cleanly', async ({
    page,
  }, testInfo) => {
    test.setTimeout(600_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      // Extrude a 30 x 20 x 10 mm box (6000 mm^3).
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 120, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-tool-sketch.rect').click();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await applyExtrudeAndClose(page);
      await expectShapeCountAndSum(harness, 1, 6000);

      // Open Split via X (desktop) or left rail button (touch/pen); default YZ + 0 misses the box.
      await openSplit(page, driver);
      await expect(page.getByTestId('split-result')).toContainText('plane does not cross the body');
      await expect(page.getByTestId('split-apply')).toBeDisabled();

      // Set offset to 10 mm and apply.
      await page.getByTestId('split-offset').click();
      if (driver.kind === 'mouse') {
        await expect(page.getByTestId('split-offset-input')).toBeFocused();
        await enterNumericValue(page, 'mouse', '10', 'apply');
      } else {
        await enterNumericValue(page, driver.kind, '10', 'done');
        await page.getByTestId('split-apply').click();
      }
      await expect(page.getByTestId('split-panel')).toHaveCount(0);
      await expect(page.getByTestId('status-pill')).toContainText('Split applied');

      // Two shapes (.A = 4000, .B = 2000) and one Split 1 feature row.
      await expectShapeCountAndSum(harness, 2, 6000);
      const docAfterSplit = await harness.readDocument();
      const rows = splitRows(docAfterSplit);
      expect(rows).toHaveLength(1);
      const splitId = rows[0]?.id ?? '';
      const modelAfter = (await harness.readHarnessState()).model;
      expect(modelAfter?.shapes.map((s) => s.featureId)).toEqual([`${splitId}.A`, `${splitId}.B`]);

      // Outliner lists both split bodies.
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      await expect(page.getByTestId('outliner-list').locator('[data-kind="body"]')).toHaveCount(2);

      // One undo restores the single body in the Outliner and the 6000 mm^3 solid.
      await page.getByTestId('rail-undo').click();
      expect(splitRows(await harness.readDocument())).toHaveLength(0);
      await expectShapeCountAndSum(harness, 1, 6000);
      if (!(await page.getByTestId('outliner-panel').isVisible())) {
        await page.getByTestId('rail-pull-right').click();
      }
      await expect(page.getByTestId('outliner-list').locator('[data-kind="body"]')).toHaveCount(1);
    } finally {
      await driver.dispose();
    }
  });

  test('panel v2: whole-body preview, Esc discards, Enter applies and returns to Select, double-click re-edits the Split', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(540_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      // A 40 x 30 x 10 mm box (12000 mm^3) centred on the origin, so the default YZ + 0 plane cuts it.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -80, dy: 60 });
      await driver.tap({ dx: 80, dy: -60 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await applyExtrudeAndClose(page);
      await expectShapeCountAndSum(harness, 1, 12_000);

      const canvas = page.getByTestId('world-view-canvas');
      const featureNames = async (): Promise<string[]> => {
        const doc = await harness.readDocument();
        const comp = doc.nodes[doc.activeComponentId];
        return comp?.kind === 'component' ? comp.features.map((f) => f.name) : [];
      };
      const volumes = async (): Promise<number[]> =>
        ((await harness.readHarnessState()).model?.shapes ?? [])
          .map((s) => Math.round(s.volumeMm3))
          .sort((a, b) => a - b);

      // No tool open: no overlay. Opening Split previews the whole result (both pieces) see-through.
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
      await page.keyboard.press('x');
      await expect(page.getByTestId('split-panel')).toBeVisible();
      await expect(page.getByTestId('split-apply')).toBeEnabled();
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
      await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '2', { timeout: 60_000 });

      // Esc discards: panel closes, overlay gone, no Split row, still one 12000 mm^3 solid.
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('split-panel')).toHaveCount(0);
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
      await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '0');
      expect(await featureNames()).toEqual(['Extrude 1']);
      await expectShapeCountAndSum(harness, 1, 12_000);

      // Offset 5 + Enter applies one Split, closes the panel, and Select is the active tool.
      await page.keyboard.press('x');
      await page.getByTestId('split-offset').click();
      await enterNumericValue(page, 'mouse', '5', 'apply');
      await expect(page.getByTestId('split-panel')).toHaveCount(0, { timeout: 60_000 });
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
      await expectShapeCountAndSum(harness, 2, 12_000);
      expect(await volumes()).toEqual([4500, 7500]);
      expect(await featureNames()).toEqual(['Extrude 1', 'Split 1']);

      // Double-click the Split row re-edits it: Body and Keep are unlocked, the preview returns, Esc keeps the row.
      const doc = await harness.readDocument();
      const comp = doc.nodes[doc.activeComponentId];
      const splitId = comp?.kind === 'component' ? comp.features[1]?.id : undefined;
      if (!splitId) throw new Error('missing Split 1');
      const openRow = async (): Promise<void> => {
        if (!(await page.getByTestId('timeline-strip').isVisible())) {
          await page.getByTestId('rail-features').click();
        }
        await page.getByTestId(`timeline-item-${splitId}`).dblclick();
        await expect(page.getByTestId('split-panel')).toBeVisible();
      };
      await openRow();
      await expect(page.getByTestId('split-panel-header')).toContainText('Body & Keep unlocked');
      await expect(page.getByTestId('split-body-unlocked')).toBeVisible();
      await expect(page.getByTestId('split-keep-a')).toBeEnabled();
      await expect(page.getByTestId('split-keep-b')).toBeEnabled();
      await expect(page.getByTestId('split-offset')).toContainText('5');
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('split-panel')).toHaveCount(0);
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
      expect(await featureNames()).toEqual(['Extrude 1', 'Split 1']);
      expect(await volumes()).toEqual([4500, 7500]);

      // Double-click a piece in the 3D view re-edits the Split too (not the Extrude under it).
      const canvasBox = await canvas.boundingBox();
      if (!canvasBox) throw new Error('world-view-canvas missing boundingBox');
      await page.mouse.dblclick(
        canvasBox.x + canvasBox.width / 2 + 30,
        canvasBox.y + canvasBox.height / 2 - 25,
      );
      await expect(page.getByTestId('split-panel')).toBeVisible();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('split-panel')).toHaveCount(0);
      expect(await featureNames()).toEqual(['Extrude 1', 'Split 1']);

      // Re-edit the offset to 10: one update (no new row), the pieces become 3000 + 9000 mm^3.
      await openRow();
      await page.getByTestId('split-offset').click();
      await enterNumericValue(page, 'mouse', '10', 'apply');
      await expect(page.getByTestId('split-panel')).toHaveCount(0, { timeout: 60_000 });
      expect(await featureNames()).toEqual(['Extrude 1', 'Split 1']);
      await expectShapeCountAndSum(harness, 2, 12_000);
      expect(await volumes()).toEqual([3000, 9000]);

      // Undo reverts only the offset edit (back to 4500 + 7500), then the Split itself.
      await page.keyboard.press('Control+z');
      await expect.poll(volumes, { timeout: 60_000 }).toEqual([4500, 7500]);
      await page.keyboard.press('Control+z');
      await expectShapeCountAndSum(harness, 1, 12_000);
      expect(await featureNames()).toEqual(['Extrude 1']);
    } finally {
      await driver.dispose();
    }
  });

  test('splits a body by a picked planar Face + offset, screenshots, re-edits, and undoes cleanly', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse Face split journey.');
    test.setTimeout(540_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      await drawAndExtrudeRect(page, driver, { dx: -80, dy: 60 }, { dx: 80, dy: -60 });
      await expectShapeCountAndSum(harness, 1, 12_000);

      await page.keyboard.press('x');
      await expect(page.getByTestId('split-panel')).toBeVisible();
      await page.getByTestId('split-tool-face').click();
      await expect(page.getByTestId('split-face-row')).toBeVisible();
      await expect(page.getByTestId('split-face-value')).toContainText('Click a planar face');
      await expect(page.getByTestId('split-apply')).toBeDisabled();

      await clickTopFaceForSplit(page);
      await expect(page.getByTestId('split-face-value')).toContainText('top face');
      await page.getByTestId('split-offset').click();
      await enterNumericValue(page, 'mouse', '-4', 'done');
      await expect(page.getByTestId('split-apply')).toBeEnabled({ timeout: 60_000 });
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-tool-preview',
        'add',
        { timeout: 60_000 },
      );
      await page.screenshot({ path: testInfo.outputPath('sp1-split-face-desktop.png') });

      await page.getByTestId('split-apply').click();
      await expect(page.getByTestId('split-panel')).toHaveCount(0, { timeout: 60_000 });
      await expectShapeCountAndSum(harness, 2, 12_000);
      expect(await sortedVolumes(harness)).toEqual([4800, 7200]);
      const rows = splitRows(await harness.readDocument());
      expect(rows).toHaveLength(1);
      expect(rows[0]?.tool).toMatchObject({ kind: 'face', offsetMm: -4 });

      await page.getByTestId('rail-features').click();
      await page.getByTestId(`timeline-item-${rows[0]?.id ?? ''}`).dblclick();
      await expect(page.getByTestId('split-face-value')).toContainText('top face');
      await expect(page.getByTestId('split-offset')).toContainText('4');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('split-panel')).toHaveCount(0);

      await page.keyboard.press('Control+z');
      await expectShapeCountAndSum(harness, 1, 12_000);
      expect(splitRows(await harness.readDocument())).toHaveLength(0);
    } finally {
      await driver.dispose();
    }
  });

  test('splits a body by a picked cutting Body keeping Outside/Inside pieces and cutting body intact', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse Body split journey.');
    test.setTimeout(540_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      await drawAndExtrudeRect(page, driver, { dx: -80, dy: 60 }, { dx: 40, dy: -60 });
      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      await drawAndExtrudeRect(page, driver, { dx: -20, dy: 60 }, { dx: 100, dy: -60 }, true);
      await expectShapeCountAndSum(harness, 2, 18_000);
      expect(await sortedVolumes(harness)).toEqual([9000, 9000]);

      await page.keyboard.press('x');
      await expect(page.getByTestId('split-panel')).toBeVisible();
      await page.getByTestId('split-tool-body').click();
      await expect(page.getByTestId('split-offset')).toHaveCount(0);
      await expect(page.getByTestId('split-keep-a')).toContainText('Outside');
      await expect(page.getByTestId('split-keep-b')).toContainText('Inside');
      await expect(page.getByTestId('split-apply')).toBeDisabled();

      // Pick the non-overlapping part of box 1 directly in 3D canvas (outside the overlap region).
      const box = await page.getByTestId('world-view-canvas').boundingBox();
      if (!box) throw new Error('world-view-canvas missing boundingBox');
      await page.mouse.click(box.x + box.width / 2 - 55, box.y + box.height / 2);
      const bodyButtons = page.getByTestId('split-tool-body-row').locator('button');
      await expect(bodyButtons.first()).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('split-apply')).toBeEnabled({ timeout: 60_000 });
      await expect(page.getByTestId('split-result')).toContainText('Outside');
      await expect(page.getByTestId('split-result')).toContainText('Inside');
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-tool-preview',
        'add',
        { timeout: 60_000 },
      );
      await page.screenshot({ path: testInfo.outputPath('sp1-split-body-desktop.png') });

      await page.keyboard.press('Enter');
      await expect(page.getByTestId('split-panel')).toHaveCount(0, { timeout: 60_000 });
      await expectShapeCountAndSum(harness, 3, 18_000);
      expect(await sortedVolumes(harness)).toEqual([4500, 4500, 9000]);
      const rows = splitRows(await harness.readDocument());
      expect(rows).toHaveLength(1);
      expect(rows[0]?.tool.kind).toBe('body');

      await page.keyboard.press('Control+z');
      await expectShapeCountAndSum(harness, 2, 18_000);
      expect(splitRows(await harness.readDocument())).toHaveLength(0);
    } finally {
      await driver.dispose();
    }
  });

  test('reopens Split to change Keep (Both -> A) and Body to split across two bodies with Outliner sync and undo', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-mouse',
      'Desktop-mouse Split Body & Keep unlock journey.',
    );
    test.setTimeout(540_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      // Two separate boxes: Body 1 at [-20..10] (9000 mm^3) and Body 2 at [-5..25] (9000 mm^3).
      await drawAndExtrudeRect(page, driver, { dx: -80, dy: 60 }, { dx: 40, dy: -60 });
      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      await drawAndExtrudeRect(page, driver, { dx: -20, dy: 60 }, { dx: 100, dy: -60 }, true);
      await expectShapeCountAndSum(harness, 2, 18_000);

      const docTwo = await harness.readDocument();
      const compTwo = docTwo.nodes[docTwo.activeComponentId];
      const extrudes =
        compTwo?.kind === 'component' ? compTwo.features.filter((f) => f.kind === 'extrude') : [];
      const ex1Id = extrudes[0]?.id ?? '';
      const ex2Id = extrudes[1]?.id ?? '';

      // Split Body 1 at YZ = -5 keeping Both (3 shapes: 4500, 4500, 9000).
      await page.keyboard.press('x');
      await expect(page.getByTestId('split-panel')).toBeVisible();
      await page.getByTestId(`split-body-${ex1Id}`).click();
      await page.getByTestId('split-offset').click();
      await enterNumericValue(page, 'mouse', '-5', 'apply');
      await expect(page.getByTestId('split-panel')).toHaveCount(0, { timeout: 60_000 });
      await expectShapeCountAndSum(harness, 3, 18_000);
      const splitId = splitRows(await harness.readDocument())[0]?.id ?? '';

      // Reopen Split 1, switch Keep from Both -> A, verify drop note + 1 dropped side on apply.
      await page.getByTestId('rail-features').click();
      await page.getByTestId(`timeline-item-${splitId}`).dblclick();
      await expect(page.getByTestId('split-panel')).toBeVisible();
      await expect(page.getByTestId(`split-body-${ex1Id}`)).toBeEnabled();
      await expect(page.getByTestId(`split-body-${ex2Id}`)).toBeEnabled();
      await page.getByTestId('split-keep-a').click();
      await expect(page.getByTestId('split-edit-drop-note')).toBeVisible();
      await page.getByTestId('split-apply').click();
      await expect(page.getByTestId('split-panel')).toHaveCount(0, { timeout: 60_000 });
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(2);
      expect(splitRows(await harness.readDocument())[0]?.keep).toBe('a');

      // Undo restores Keep = both and 3 shapes.
      await page.keyboard.press('Control+z');
      await expectShapeCountAndSum(harness, 3, 18_000);
      expect(splitRows(await harness.readDocument())[0]?.keep).toBe('both');

      // Reopen Split 1, switch Body to split from Body 1 to Body 2 (offset +10, keep A) -> Body 1 whole, Body 2 split.
      await page.getByTestId('rail-features').click();
      await page.getByTestId(`timeline-item-${splitId}`).dblclick();
      await expect(page.getByTestId('split-panel')).toBeVisible();
      await page.getByTestId(`split-body-${ex2Id}`).click();
      await page.getByTestId('split-offset').click();
      await enterNumericValue(page, 'mouse', '10', 'done');
      await page.getByTestId('split-keep-a').click();
      await page.getByTestId('split-apply').click();
      await expect(page.getByTestId('split-panel')).toHaveCount(0, { timeout: 60_000 });

      const switchedRow = splitRows(await harness.readDocument())[0];
      expect(switchedRow?.bodyId).toBe(ex2Id);
      expect(switchedRow?.keep).toBe('a');
      await expect
        .poll(
          async () =>
            ((await harness.readHarnessState()).model?.shapes ?? []).map((s) => s.featureId).sort(),
          { timeout: 60_000 },
        )
        .toEqual([ex1Id, `${splitId}.A`].sort());

      await page.keyboard.press('Control+z');
      await expectShapeCountAndSum(harness, 3, 18_000);
      expect(splitRows(await harness.readDocument())[0]?.bodyId).toBe(ex1Id);
    } finally {
      await driver.dispose();
    }
  });

  test('preselected planar Face opens same-body Split with interactive 3D gizmo, tilt cut, OFFS slider, and undo', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse Split Face gizmo journey.');
    test.setTimeout(540_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      await drawAndExtrudeRect(page, driver, { dx: -80, dy: 60 }, { dx: 80, dy: -60 });
      await expectShapeCountAndSum(harness, 1, 12_000);

      // Preselect planar top face of Body 1 before triggering Split.
      await pickSelectMode(page, 'face');
      await clickTopFaceForSplit(page);

      await page.keyboard.press('x');
      await expect(page.getByTestId('split-panel')).toBeVisible();
      await expect(page.getByTestId('split-face-row')).toBeVisible();
      await expect(page.getByTestId('split-face-value')).toContainText('top face');
      await expect(page.getByTestId('rail-slider-right')).toHaveAttribute(
        'data-slider-param',
        'split-offset',
      );

      const overlay = page.getByTestId('split-gizmo-overlay');
      await expect(overlay).toBeVisible();
      const negX = Number(await overlay.getAttribute('data-neg-x'));
      const negY = Number(await overlay.getAttribute('data-neg-y'));
      const posX = Number(await overlay.getAttribute('data-pos-x'));
      const posY = Number(await overlay.getAttribute('data-pos-y'));
      const negHandleBox = await page.getByTestId('split-gizmo-offset-neg-handle').boundingBox();
      if (!negHandleBox) throw new Error('split-gizmo-offset-neg-handle missing boundingBox');
      const startX = negHandleBox.x + negHandleBox.width / 2;
      const startY = negHandleBox.y + negHandleBox.height / 2;
      const dx = (negX - posX) * 0.15;
      const dy = (negY - posY) * 0.15;
      await page.mouse.move(startX, startY);
      await page.mouse.down();
      await page.mouse.move(startX + dx, startY + dy, { steps: 6 });
      await page.mouse.up();

      const draggedOffset = Number(await overlay.getAttribute('data-offset-mm'));
      expect(draggedOffset).toBeLessThan(-0.2);

      // Center snaps the cutting plane cleanly to the body midpoint (-5 mm for 10 mm box).
      await page.getByTestId('split-center-btn').click();
      await expect(overlay).toHaveAttribute('data-offset-mm', '-5');

      // Also tilt the transparent cutting plane via Tilt U = 15°.
      await page.getByTestId('split-tilt-u').click();
      await enterNumericValue(page, 'mouse', '15', 'done');
      await expect(page.getByTestId('split-apply')).toBeEnabled({ timeout: 60_000 });
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-tool-preview',
        'add',
        { timeout: 60_000 },
      );
      await page.screenshot({ path: testInfo.outputPath('split-face-gizmo-desktop.png') });

      await page.getByTestId('split-apply').click();
      await expect(page.getByTestId('split-panel')).toHaveCount(0, { timeout: 60_000 });
      await expectShapeCountAndSum(harness, 2, 12_000);

      const docAfter = await harness.readDocument();
      const splitRow = splitRows(docAfter)[0];
      expect(splitRow?.tool.kind).toBe('face');
      if (splitRow?.tool.kind === 'face') {
        expect(splitRow.tool.tiltUDeg).toBe(15);
      }

      // Reopen Split 1 via Features double-click and verify Tilt U persists.
      await page.getByTestId('rail-features').click();
      await page.getByTestId(`timeline-item-${splitRow?.id ?? ''}`).dblclick();
      await expect(page.getByTestId('split-panel')).toBeVisible();
      await expect(page.getByTestId('split-tilt-u')).toContainText('15');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('split-panel')).toHaveCount(0);

      // Undo cleanly restores the single original body.
      await page.keyboard.press('Control+z');
      await expectShapeCountAndSum(harness, 1, 12_000);
    } finally {
      await driver.dispose();
    }
  });

  test('keeps Split Face card crease-safe with >= 44 px actions and interactive gizmo on inner-screen-touch', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'inner-screen-touch',
      'Inner-screen touch Split Face gizmo journey.',
    );
    test.setTimeout(540_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      await drawAndExtrudeRect(page, driver, { dx: -80, dy: 60 }, { dx: 80, dy: -60 });
      await expectShapeCountAndSum(harness, 1, 12_000);

      await openSplit(page, driver);
      await page.getByTestId('split-tool-face').click();
      await clickTopFaceForSplit(page);
      await expect(page.getByTestId('split-face-value')).toContainText('top face');

      await page.getByTestId('split-center-btn').click();
      const overlay = page.getByTestId('split-gizmo-overlay');
      await expect(overlay).toBeVisible();
      expect(Number(await overlay.getAttribute('data-offset-mm'))).toBeLessThan(-1);

      await expect(page.getByTestId('split-apply')).toBeEnabled({ timeout: 60_000 });
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-tool-preview',
        'add',
        { timeout: 60_000 },
      );

      const panelBox = await page.getByTestId('split-panel').boundingBox();
      const cancelBox = await page.getByTestId('split-cancel').boundingBox();
      const applyBox = await page.getByTestId('split-apply').boundingBox();
      if (!panelBox || !cancelBox || !applyBox) {
        throw new Error('Missing split panel or action button boundingBox on inner screen');
      }
      expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(376);
      expect(cancelBox.height).toBeGreaterThanOrEqual(44);
      expect(applyBox.height).toBeGreaterThanOrEqual(44);

      await page.screenshot({ path: testInfo.outputPath('split-face-gizmo-inner.png') });
    } finally {
      await driver.dispose();
    }
  });
});
