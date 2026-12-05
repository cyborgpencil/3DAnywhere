import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument, SplitFeature } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  type HarnessClient,
  type InputDriver,
} from '../drivers';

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

test.describe('split body journey', () => {
  test('splits an extruded box by YZ + offset into two bodies in Outliner and undoes cleanly', async ({
    page,
  }, testInfo) => {
    test.setTimeout(600_000);
    await page.goto('/');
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
    await page.goto('/');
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

      // Double-click the Split row re-edits it: Body and Keep are fixed, the preview returns, Esc keeps the row.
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
      await expect(page.getByTestId('split-keep-a')).toBeDisabled();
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
});
