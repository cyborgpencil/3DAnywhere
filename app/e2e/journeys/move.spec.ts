import { expect, test, type Page } from '@playwright/test';
import type { MoveFeature, ProjectDocument } from '@3da/core';
import { settledCamera } from '../drivers/cameraFrames';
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

function moveRows(doc: ProjectDocument): MoveFeature[] {
  const comp = doc.nodes[doc.activeComponentId];
  const features = comp?.kind === 'component' ? comp.features : [];
  return features.filter((f): f is MoveFeature => f.kind === 'move');
}

async function minX(harness: HarnessClient): Promise<number | null> {
  const model = (await harness.readHarnessState()).model;
  return model?.status === 'ok' && model.shapes.length === 1
    ? (model.shapes[0]?.boundingBoxMm.min.x ?? null)
    : null;
}

async function expectMinX(harness: HarnessClient, want: number): Promise<void> {
  await expect
    .poll(async () => Math.abs(((await minX(harness)) ?? Number.NaN) - want) < 0.05, {
      timeout: 60_000,
    })
    .toBe(true);
}

/** Types one X (or Y) distance into the open Move card and applies it (keyboard or pad). */
async function typeDistance(
  page: Page,
  driver: InputDriver,
  axis: 'x' | 'y',
  value: string,
): Promise<void> {
  await page.getByTestId(`move-${axis}`).click();
  if (driver.kind === 'mouse') {
    await expect(page.getByTestId(`move-${axis}-input`)).toBeFocused();
    await enterNumericValue(page, 'mouse', value, 'apply');
  } else {
    await enterNumericValue(page, driver.kind, value, 'done');
    await page.getByTestId('move-apply').click();
  }
  await expect(page.getByTestId('move-panel')).toHaveCount(0);
}

async function startMove(page: Page, driver: InputDriver, viaKey: boolean): Promise<void> {
  if (viaKey && driver.kind === 'mouse') {
    await page.keyboard.press('g');
  } else {
    await page.getByTestId('rail-move').click();
  }
  await expect(page.getByTestId('move-panel')).toBeVisible();
}

test.describe('move journey (one Move tool for solids, sketches and sketch entities)', () => {
  test('moves a solid, a sketch entity and a whole sketch, each as one undo step with a Features row', async ({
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

      // With nothing to move the Move rail button says so and does not open the card.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-move').click();
      await expect(page.getByTestId('move-panel')).toHaveCount(0);
      await expect(page.getByTestId('status-pill')).toContainText('Select something to move');
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-sketch').click();

      // A 30 x 20 mm rectangle extruded 10 mm.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 120, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-tool-sketch.rect').click();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await page.getByTestId('extrude-apply').click();
      // Owner decision 2026-12-04: the panel stays open after apply and Select is the tool.
      await expect(page.getByTestId('extrude-panel')).toHaveAttribute('data-applied', 'true');
      await page.getByTestId('extrude-cancel').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expectMinX(harness, 0);

      // Solid: the new Extrude is selected (canvas picks feed the same tool), G, type 20, Enter.
      await page.getByTestId('view-cube-fit').click();
      await driver.tap({ dx: 0, dy: 0 });
      await startMove(page, driver, true);
      await expect(page.getByTestId('rail-move')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByTestId('status-pill')).toContainText('Extrude 1 · Move');
      const before = await harness.readDocument();
      if (driver.kind === 'mouse') {
        await expect(page.getByTestId('move-x')).toBeFocused();
        await page.keyboard.type('20');
        await page.keyboard.press('Enter');
        await expect(page.getByTestId('move-panel')).toHaveCount(0);
      } else {
        await typeDistance(page, driver, 'x', '20');
      }
      await expectMinX(harness, 20);
      const afterSolid = moveRows(await harness.readDocument());
      expect(afterSolid.length).toBe(1);
      expect(afterSolid[0]).toMatchObject({
        name: 'Move 1 · Extrude 1',
        targetKind: 'solid',
        deltaMm: { x: 20, y: 0, z: 0 },
      });

      // One undo step puts the document and the solid back; redo moves it again.
      await page.getByTestId('rail-undo').click();
      expect(await harness.readDocument()).toEqual(before);
      await expectMinX(harness, 0);
      await page.getByTestId('rail-redo').click();
      await expectMinX(harness, 20);
      if (driver.kind === 'mouse') {
        await page.keyboard.press('Control+z');
        await expectMinX(harness, 0);
        await page.keyboard.press('Control+y');
        await expectMinX(harness, 20);
      }

      // The Features list feeds the same tool: pick the Extrude row, open Move, Esc closes it.
      await page.getByTestId('rail-features').click();
      const rows = await harness.readDocument();
      const comp = rows.nodes[rows.activeComponentId];
      const extrudeId = comp?.kind === 'component' ? comp.features[0]?.id : undefined;
      expect(extrudeId).toBeDefined();
      await page
        .getByTestId(`timeline-item-${extrudeId ?? ''}`)
        .getByRole('button', { name: 'Extrude 1' })
        .click();
      await startMove(page, driver, false);
      await expect(page.getByTestId('status-pill')).toContainText('Extrude 1 · Move');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('move-panel')).toHaveCount(0);

      // Sketch entity: clear the solid selection, go back to the sketch, pick the corner node and
      // move it 5 mm in X in the plane.
      await driver.tap({ dx: -200, dy: 150 });
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-sketch').click();
      await page.getByTestId('view-cube-look-at').click();
      await settledCamera(() => harness.readHarnessState());
      await driver.tap({ dx: 0, dy: 0 });
      await expect
        .poll(async () => (await harness.readHarnessState()).overlays?.selectedNode ?? null)
        .not.toBeNull();
      await startMove(page, driver, true);
      await expect(page.getByTestId('status-pill')).toContainText('1 entity · Move');
      await expect(page.getByTestId('move-z')).toContainText('—');
      await typeDistance(page, driver, 'x', '5');
      const afterEntity = await harness.readDocument();
      const sketch = afterEntity.nodes[afterEntity.activeSketchId ?? ''];
      const xs =
        sketch?.kind === 'sketch'
          ? Object.values(sketch.entities)
              .filter((e) => e.kind === 'point')
              .map((p) => p.xMm)
          : [];
      expect(Math.min(...xs)).toBeCloseTo(5, 2);
      expect(moveRows(afterEntity).map((r) => r.name)).toEqual([
        'Move 1 · Extrude 1',
        'Move 2 · 1 entity',
      ]);
      expect(moveRows(afterEntity)[1]).toMatchObject({ targetKind: 'entity' });

      // Whole sketch: nothing picked, so Move takes the sketch plane; the extrude rebuilds.
      await driver.tap({ dx: -200, dy: 150 });
      await startMove(page, driver, true);
      await expect(page.getByTestId('status-pill')).toContainText('in the sketch plane');
      await typeDistance(page, driver, 'y', '10');
      const afterSketch = await harness.readDocument();
      const names = moveRows(afterSketch).map((r) => r.name);
      expect(names.length).toBe(3);
      expect(names[2]).toMatch(/^Move 3 · /);
      expect(moveRows(afterSketch)[2]).toMatchObject({ targetKind: 'sketch' });
      const moved = afterSketch.nodes[afterSketch.activeSketchId ?? ''];
      const plane = moved?.kind === 'sketch' ? afterSketch.nodes[moved.planeId] : undefined;
      expect(plane?.kind === 'plane' ? plane.originMm : null).toEqual({ x: 0, y: 10, z: 0 });
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect
        .poll(async () => {
          const shape = (await harness.readHarnessState()).model?.shapes[0];
          return shape ? Math.round(shape.boundingBoxMm.min.y) : null;
        })
        .toBe(10);

      // Each move is its own undo step (mode switches are steps too): undo until no Move row is
      // left, and the original sketch and solid are back.
      for (let step = 0; step < 8; step += 1) {
        if (moveRows(await harness.readDocument()).length === 0) break;
        const rowsBefore = moveRows(await harness.readDocument()).length;
        await page.getByTestId('rail-undo').click();
        await page.waitForTimeout(50);
        expect(moveRows(await harness.readDocument()).length).toBeLessThanOrEqual(rowsBefore);
      }
      expect(moveRows(await harness.readDocument()).length).toBe(0);
      await expectMinX(harness, 0);
    } finally {
      await driver.dispose();
    }
  });
});
