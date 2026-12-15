import { expect, test, type Page } from '@playwright/test';
import type { MoveFeature, ProjectDocument } from '@3da/core';
import { settledCamera } from '../drivers/cameraFrames';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  type HarnessClient,
  type InputDriver,
  gotoApp,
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
    await gotoApp(page);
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
      await page.getByTestId('bottom-ctx-action-0').click();
      await page.getByTestId('view-cube-face-top').click();
      await settledCamera(() => harness.readHarnessState());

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
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expectMinX(harness, 0);

      // Solid: select the Extrude, G (or rail Move), verify zero-delta OK is disabled, enter 20 and
      // check the live turquoise preview ghost while the original solid stays at minX 0 before Apply.
      await page.getByTestId('view-cube-fit').click();
      await settledCamera(() => harness.readHarnessState());
      await driver.tap({ dx: 0, dy: 0 });
      await startMove(page, driver, true);
      await expect(page.getByTestId('rail-move')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByTestId('status-pill')).toContainText('Extrude 1 · Move');
      await expect(page.getByTestId('move-apply')).toBeDisabled();
      const before = await harness.readDocument();
      const canvas = page.getByTestId('world-view-canvas');
      if (driver.kind === 'mouse') {
        await expect(page.getByTestId('move-x')).toBeFocused();
        await page.keyboard.type('20');
        await page.keyboard.press('Tab');
        await expect(canvas).toHaveAttribute('data-tool-preview', 'add');
        await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '1');
        await expect(canvas).toHaveAttribute('data-tool-preview-offset', '20.0,0.0,0.0');
        await expectMinX(harness, 0);
        await expect(page.getByTestId('move-apply')).toBeEnabled();
        await page.keyboard.press('Enter');
        await expect(page.getByTestId('move-panel')).toHaveCount(0);
      } else {
        await page.getByTestId('move-x').click();
        await enterNumericValue(page, driver.kind, '20', 'done');
        await expect(canvas).toHaveAttribute('data-tool-preview', 'add');
        await expect(canvas).toHaveAttribute('data-tool-preview-offset', '20.0,0.0,0.0');
        await page.getByTestId('move-apply').click();
        await expect(page.getByTestId('move-panel')).toHaveCount(0);
      }
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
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

      // Features open + Esc order: with Move and Features both open, first Esc cancels Move
      // (0 undo entries, Features stays visible), second Esc closes Features.
      const docBeforeEsc = await harness.readDocument();
      if (driver.kind === 'mouse') {
        await page.getByTestId('view-cube-fit').click();
        await settledCamera(() => harness.readHarnessState());
        await driver.tap({ dx: 0, dy: 0 });
        await page.keyboard.press('g');
        await expect(page.getByTestId('move-panel')).toBeVisible();
        await page.getByTestId('rail-features').click();
        await expect(page.getByTestId('features-panel')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('move-panel')).toHaveCount(0);
        await expect(page.getByTestId('features-panel')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('features-panel')).toHaveCount(0);
        expect(await harness.readDocument()).toEqual(docBeforeEsc);
      }
      await page.getByTestId('rail-features').click();
      const rows = await harness.readDocument();
      const comp = rows.nodes[rows.activeComponentId];
      const extrudeId = comp?.kind === 'component' ? comp.features[0]?.id : undefined;
      expect(extrudeId).toBeDefined();
      await page.getByTestId(`timeline-name-${extrudeId ?? ''}`).click();
      await startMove(page, driver, false);
      await expect(page.getByTestId('status-pill')).toContainText('Extrude 1 · Move');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('move-panel')).toHaveCount(0);

      // Sketch entity: clear the solid selection, go back to the sketch, pick the corner node and
      // move it 5 mm in X in the plane.
      await driver.tap({ dx: -200, dy: 150 });
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-sketch').click();
      await page.getByTestId('bottom-ctx-action-0').click();
      await page.getByTestId('view-cube-look-at').click();
      await settledCamera(() => harness.readHarnessState());
      const camState = (await harness.readHarnessState()).camera;
      const pxPerMm = 4 * camState.zoom;
      const originTap = {
        dx: Math.round(-camState.target.x * pxPerMm),
        dy: Math.round(camState.target.y * pxPerMm),
      };
      await driver.tap(originTap);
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
        'Move 2 · Node 1',
      ]);
      expect(moveRows(afterEntity)[1]).toMatchObject({ targetKind: 'entity' });

      // Locked entity: placing a node with fixed X/Y at (0, 0) blocks Move live in status pill + keeps OK disabled.
      await page.getByTestId('rail-tool-sketch.node').click();
      await driver.tap(originTap);
      await page.getByTestId('popup-field-x').click();
      await enterNumericValue(page, driver.kind, '0', 'next');
      await enterNumericValue(page, driver.kind, '0', 'done');
      await page.getByTestId('tool-popup-apply').click();
      if (
        (await page.getByTestId('rail-tool-sketch.node').getAttribute('aria-pressed')) === 'true'
      ) {
        await page.getByTestId('rail-tool-sketch.node').click();
      }
      await driver.tap(originTap);
      await startMove(page, driver, true);
      await page.getByTestId('move-x').click();
      await enterNumericValue(page, driver.kind, '10', 'done');
      await expect(page.getByTestId('status-pill')).toContainText('Blocked:');
      await expect(page.getByTestId('move-blocked-banner')).toBeVisible();
      await expect(page.getByTestId('move-blocked-reason')).toContainText('Blocked:');
      await expect(page.getByTestId('move-unlock-blockers')).toBeVisible();
      await expect(page.getByTestId('move-apply')).toBeDisabled();
      await page.getByTestId('move-cancel').click();
      await expect(page.getByTestId('move-panel')).toHaveCount(0);
      await page.getByTestId('rail-undo').click();

      // Whole sketch: nothing picked, so Move takes the sketch plane and previews ghost lines;
      // typing Y = 10 shows ghost lines before OK, and OK rebuilds the extrude.
      await driver.tap({ dx: -200, dy: 150 });
      await startMove(page, driver, true);
      await expect(page.getByTestId('status-pill')).toContainText('in the sketch plane');
      await page.getByTestId('move-y').click();
      await enterNumericValue(page, driver.kind === 'mouse' ? 'mouse' : driver.kind, '10', 'done');
      await expect
        .poll(async () => Number(await canvas.getAttribute('data-ghost-lines')))
        .toBeGreaterThan(0);
      await page.getByTestId('move-apply').click();
      await expect(page.getByTestId('move-panel')).toHaveCount(0);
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

  test('reopens a Move feature from Features (double-click and Edit button), edits delta and rotation in place, and undoes cleanly', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse Move reopen journey.');
    test.setTimeout(540_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      // Build a 30 x 20 x 10 mm box and Move it +20 mm in X.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 120, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-tool-sketch.rect').click();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expectMinX(harness, 0);

      await page.getByTestId('view-cube-fit').click();
      await settledCamera(() => harness.readHarnessState());
      await driver.tap({ dx: 0, dy: 0 });
      await startMove(page, driver, true);
      await page.getByTestId('move-x').click();
      await enterNumericValue(page, 'mouse', '20', 'apply');
      await expect(page.getByTestId('move-panel')).toHaveCount(0);
      await expectMinX(harness, 20);

      const createdRows = moveRows(await harness.readDocument());
      expect(createdRows).toHaveLength(1);
      const moveId = createdRows[0]?.id ?? '';

      // Double-click Move 1 in Features to reopen it, verify Editing badge and unlocked inputs, then Esc.
      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId(`timeline-item-${moveId}`)).toBeVisible();
      await page.getByTestId(`timeline-item-${moveId}`).dblclick();
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await expect(page.getByTestId('move-panel-header')).toContainText('Move 1');
      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId(`timeline-editing-${moveId}`)).toBeVisible();
      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId('move-x')).toContainText('20');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('move-panel')).toHaveCount(0);

      // Reopen via the Edit button, change X=15, Z=5, Rz=15, and apply in place.
      await page.getByTestId('rail-features').click();
      await page.getByTestId(`timeline-edit-${moveId}`).click();
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await page.getByTestId('move-x').click();
      await enterNumericValue(page, 'mouse', '15', 'done');
      await page.getByTestId('move-z').click();
      await enterNumericValue(page, 'mouse', '5', 'done');
      await page.getByTestId('move-mode-rotate').click();
      await page.getByTestId('move-rz').click();
      await enterNumericValue(page, 'mouse', '15', 'apply');
      await expect(page.getByTestId('move-panel')).toHaveCount(0);

      const editedRows = moveRows(await harness.readDocument());
      expect(editedRows).toHaveLength(1);
      expect(editedRows[0]).toMatchObject({
        id: moveId,
        deltaMm: { x: 15, y: 0, z: 5 },
        rotationDeg: { x: 0, y: 0, z: 15 },
      });
      await expect
        .poll(
          async () =>
            (await harness.readHarnessState()).model?.shapes[0]?.boundingBoxMm.min.z ?? null,
          {
            timeout: 60_000,
          },
        )
        .toBeCloseTo(5, 1);

      // Undo reverts only the Move edit back to X=20; Redo restores X=15, Z=5, Rz=15.
      await page.keyboard.press('Control+z');
      await expectMinX(harness, 20);
      expect(moveRows(await harness.readDocument())[0]?.deltaMm).toEqual({ x: 20, y: 0, z: 0 });
      await page.keyboard.press('Control+y');
      await expect
        .poll(
          async () =>
            (await harness.readHarnessState()).model?.shapes[0]?.boundingBoxMm.min.z ?? null,
          {
            timeout: 60_000,
          },
        )
        .toBeCloseTo(5, 1);
    } finally {
      await driver.dispose();
    }
  });

  test('shows blocked Move reason and Unlock button inline in MovePanel for typed-coordinate locks, unlocks in 1 Undo step, and applies', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-mouse' && testInfo.project.name !== 'inner-screen-touch',
      'Desktop & inner-screen blocked-Move inline unlock journey.',
    );
    test.setTimeout(120_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await page.getByTestId('view-cube-look-at').click();
      await settledCamera(() => harness.readHarnessState());

      // Place a sketch node at (0, 0) via typed coordinates -> creates locked distance-x and distance-y.
      await page.getByTestId('rail-tool-sketch.node').click();
      await driver.tap({ dx: 0, dy: 0 });
      await page.getByTestId('popup-field-x').click();
      await enterNumericValue(page, driver.kind, '0', 'next');
      await enterNumericValue(page, driver.kind, '0', 'done');
      await page.getByTestId('tool-popup-apply').click();
      if (
        (await page.getByTestId('rail-tool-sketch.node').getAttribute('aria-pressed')) === 'true'
      ) {
        await page.getByTestId('rail-tool-sketch.node').click();
      }

      // Select the node and open Move (G).
      const camState = (await harness.readHarnessState()).camera;
      const pxPerMm = 4 * camState.zoom;
      await driver.tap({
        dx: Math.round(-camState.target.x * pxPerMm),
        dy: Math.round(camState.target.y * pxPerMm),
      });
      await expect
        .poll(async () => (await harness.readHarnessState()).overlays?.selectedNode ?? null)
        .not.toBeNull();

      await startMove(page, driver, testInfo.project.name === 'desktop-mouse');
      await page.getByTestId('move-y').click();
      await enterNumericValue(page, driver.kind, '-10', 'done');

      await expect(page.getByTestId('move-apply')).toBeDisabled();
      await expect(page.getByTestId('move-blocked-banner')).toBeVisible();
      await expect(page.getByTestId('move-blocked-reason')).toContainText('Blocked:');
      const unlockBtn = page.getByTestId('move-unlock-blockers');
      await expect(unlockBtn).toBeVisible();

      if (testInfo.project.name === 'inner-screen-touch') {
        const panelBox = await page.getByTestId('move-panel').boundingBox();
        const btnBox = await unlockBtn.boundingBox();
        expect(panelBox ? panelBox.x + panelBox.width : 999).toBeLessThanOrEqual(376);
        expect(btnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      } else {
        await page.screenshot({ path: testInfo.outputPath('built-move-lock-desktop.png') });
      }

      // Unlock blockers -> inline banner disappears and OK enables without closing MovePanel.
      await unlockBtn.click();
      await expect(page.getByTestId('move-blocked-banner')).toHaveCount(0);
      await expect(page.getByTestId('move-apply')).toBeEnabled();

      // Apply the -10 mm Y move.
      await page.getByTestId('move-apply').click();
      await expect(page.getByTestId('move-panel')).toHaveCount(0);
      const docMoved = await harness.readDocument();
      const skMoved = docMoved.nodes[docMoved.activeSketchId ?? ''];
      const pts =
        skMoved?.kind === 'sketch'
          ? Object.values(skMoved.entities).filter((e) => e.kind === 'point')
          : [];
      expect(pts[0]?.yMm).toBeCloseTo(-10, 2);

      // Undo Move, then Undo Unlock -> point returns to (0, 0) and dimensions re-lock in 1 step each.
      await page.getByTestId('rail-undo').click();
      await page.getByTestId('rail-undo').click();
      const docReverted = await harness.readDocument();
      const skReverted = docReverted.nodes[docReverted.activeSketchId ?? ''];
      if (skReverted?.kind !== 'sketch') throw new Error('Sketch missing after Undo');
      expect(Object.values(skReverted.dimensions).every((d) => d.locked)).toBe(true);
    } finally {
      await driver.dispose();
    }
  });
});
