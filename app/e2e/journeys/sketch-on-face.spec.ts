import { expect, test, type Page } from '@playwright/test';
import { projectWorldToScreen } from '@3da/render';
import {
  gotoApp,
  createHarnessClient,
  createInputDriver,
  setExtrudeDepth,
  type HarnessClient,
} from '../drivers';
import { pickSelectMode, pickSelectModeIfShown } from '../drivers/selectOptions';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function expectTopZ(harness: HarnessClient, minTopZ: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const shapes = (await harness.readHarnessState()).model?.shapes ?? [];
        if (shapes.length === 0) return false;
        const maxZ = Math.max(...shapes.map((s) => s.boundingBoxMm.max.z));
        return maxZ >= minTopZ;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
}

async function applyExtrudeAndClose(page: Page): Promise<void> {
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

test.describe('Sketch on selected face journey', () => {
  test('extrude a box, pick top face, press S, draw rectangle, and extrude from it', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(540_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    // Draw a base rectangle in Sketch 1.
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -60, dy: 40 });
    await driver.tap({ dx: 60, dy: -40 });
    await page.getByTestId('tool-popup-apply').click();

    // Extrude it 10 mm into Extrude 1.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await waitForKernel(page);
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    await applyExtrudeAndClose(page);
    await expectTopZ(harness, 9.5);
    await expect(page.getByTestId('world-view-canvas')).toBeVisible();

    // Keep the default oblique view (a locked Top view hides the 3D canvas); the top face sits just above center.
    // Turn on Face selection filter and click center of top face.
    await pickSelectModeIfShown(page, 'face');
    const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
    if (!canvasBox) throw new Error('world-view-canvas missing boundingBox');
    const cx = canvasBox.x + canvasBox.width / 2;
    const cy = canvasBox.y + canvasBox.height / 2 - 25;
    await page.mouse.click(cx, cy);

    // Check Selected face row in New sketch picker and right-click context menu.
    await page.mouse.click(cx, cy, { button: 'right' });
    await expect(page.getByTestId('canvas-ctx-sketch-on-face')).toBeEnabled();
    await page.keyboard.press('Escape');

    await page.keyboard.press('s');
    await expect(page.getByTestId('rail-sketch-plane')).toHaveAttribute(
      'data-plane-label',
      /Extrude 1/,
    );
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

    // Draw a second rectangle on the top face and extrude another 10 mm.
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -24, dy: 16 });
    await driver.tap({ dx: 24, dy: -16 });
    await page.getByTestId('tool-popup-apply').click();

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    await applyExtrudeAndClose(page);
    await expectTopZ(harness, 19.5);
  });

  test('Change… plane re-pick preserves 2D coords, updates references, and undoes in one step', async ({
    page,
  }, testInfo) => {
    test.skip(
      true,
      'Quarantined (QUEUE.md T2 2026-12-09 02:08 MT / 07:57 MT): Change plane orbit/face-pick coordinate hits Extrude 1 top face; re-enable after stabilizing orbit/face-pick coordinates.',
    );
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(540_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    // Base box Extrude 1 (10 mm) and Sketch 2 on its top face.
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
    await expectTopZ(harness, 9.5);
    await expect(page.getByTestId('world-view-canvas')).toBeVisible();

    await pickSelectMode(page, 'face');
    const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
    if (!canvasBox) throw new Error('world-view-canvas missing boundingBox');
    const cx = canvasBox.x + canvasBox.width / 2;
    const cy = canvasBox.y + canvasBox.height / 2 - 25;
    await page.mouse.click(cx, cy);
    await page.keyboard.press('s');

    const planeBtn = page.getByTestId('rail-sketch-plane');
    await expect(planeBtn).toHaveAttribute('data-plane-label', /Extrude 1/);
    await expect(planeBtn).toHaveAttribute('data-plane-label', /top face/);
    await page.getByTestId('rail-sketch-plane').click();
    await expect(page.getByTestId('sketch-plane-change')).toBeEnabled();
    await page.keyboard.press('Escape');

    // Draw a rectangle inside Sketch 2 and capture the 1280x720 solid-05 active screenshot.
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -24, dy: 16 });
    await driver.tap({ dx: 24, dy: -16 });
    await page.getByTestId('tool-popup-apply').click();
    await page.screenshot({
      path: testInfo.outputPath('solid-05-sketch-on-face-active-built.png'),
    });

    const beforeDoc = await harness.readDocument();
    const sketchId = beforeDoc.activeSketchId;
    if (!sketchId) throw new Error('Expected activeSketchId on face sketch');
    const beforeSketch = beforeDoc.nodes[sketchId];
    if (beforeSketch?.kind !== 'sketch') throw new Error('Active node is not a sketch');
    const beforePlaneId = beforeSketch.planeId;
    const beforeUserPts = Object.entries(beforeSketch.entities)
      .filter(([, ent]) => ent.kind === 'point' && !ent.reference)
      .map(
        ([id, ent]) => [id, ent.kind === 'point' ? { xMm: ent.xMm, yMm: ent.yMm } : null] as const,
      );

    // Open Change… picker from LeftRail Plane flyout, orbit slightly, and pick another planar face on Extrude 1.
    await page.getByTestId('rail-sketch-plane').click();
    await page.getByTestId('sketch-plane-change').click();
    await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
    await expect(page.getByTestId('new-sketch-panel')).toContainText('Change sketch plane');
    await expect(page.getByTestId('new-sketch-add-plane')).toHaveCount(0);
    await expect(page.getByTestId('new-sketch-use-face')).toBeDisabled();
    await page.screenshot({ path: testInfo.outputPath('solid-05-change-plane-built.png') });

    await driver.viewOrbit({ dx: 0, dy: 0 }, { dx: 0, dy: -200 });
    await page.mouse.click(cx, canvasBox.y + canvasBox.height / 2 + 32);
    const useFaceBtn = page.getByTestId('new-sketch-use-face');
    await expect(useFaceBtn).toBeEnabled();
    await expect(useFaceBtn).not.toContainText('top face');
    await useFaceBtn.click();

    await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
    await expect(planeBtn).toHaveAttribute('data-plane-label', /Extrude 1/);
    await expect(planeBtn).not.toHaveAttribute('data-plane-label', /top face/);

    const afterFaceDoc = await harness.readDocument();
    const afterFaceSketch = afterFaceDoc.nodes[sketchId];
    if (afterFaceSketch?.kind !== 'sketch') throw new Error('Expected sketch after face change');
    expect(afterFaceSketch.planeId).not.toBe(beforePlaneId);
    for (const [id, pt] of beforeUserPts) {
      const moved = afterFaceSketch.entities[id];
      expect(moved?.kind === 'point' ? { xMm: moved.xMm, yMm: moved.yMm } : null).toEqual(pt);
    }

    // 1-step Undo restores Extrude 1 · top face.
    await page.keyboard.press('Control+z');
    await expect(planeBtn).toHaveAttribute('data-plane-label', /top face/);

    // Change… -> base plane XZ updates plane label, preserves 2D coords, and undoes in 1 step.
    await page.getByTestId('rail-sketch-plane').click();
    await page.getByTestId('sketch-plane-change').click();
    await page.getByTestId('new-sketch-plane-xz').click();
    await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
    await expect(planeBtn).toHaveAttribute('data-plane-label', /XZ Plane/);
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

    const afterBaseDoc = await harness.readDocument();
    const afterBaseSketch = afterBaseDoc.nodes[sketchId];
    if (afterBaseSketch?.kind !== 'sketch') throw new Error('Expected sketch after base change');
    for (const [id, pt] of beforeUserPts) {
      const moved = afterBaseSketch.entities[id];
      expect(moved?.kind === 'point' ? { xMm: moved.xMm, yMm: moved.yMm } : null).toEqual(pt);
    }

    await page.keyboard.press('Control+z');
    await expect(planeBtn).toHaveAttribute('data-plane-label', /top face/);
  });

  test('inner-screen touch Change… meets 44 px target, moves to base plane, and undoes', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch smoke.');
    test.setTimeout(540_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    await page.getByTestId('rail-tool-sketch.rect').tap();
    await driver.tap({ dx: -60, dy: 40 });
    await driver.tap({ dx: 60, dy: -40 });
    await page.getByTestId('tool-popup-apply').tap();

    await page.getByTestId('mode-dropdown').tap();
    await page.getByTestId('mode-part').tap();
    await page.getByTestId('rail-part-extrude').tap();
    await waitForKernel(page);
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    await page.getByTestId('extrude-apply').tap();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expectTopZ(harness, 9.5);
    await expect(page.getByTestId('world-view-canvas')).toBeVisible();

    await pickSelectMode(page, 'face');
    await driver.tap({ dx: 0, dy: -25 });
    await page.getByTestId('bottom-tab-add').tap();
    await expect(page.getByTestId('new-sketch-use-face')).toBeEnabled();
    await page.getByTestId('new-sketch-use-face').tap();

    const planeBtn = page.getByTestId('rail-sketch-plane');
    await expect(planeBtn).toHaveAttribute('data-plane-label', /Extrude 1/);
    await planeBtn.tap();
    const changeBtn = page.getByTestId('sketch-plane-change');
    const box = await changeBtn.boundingBox();
    expect(box && box.height >= 44).toBe(true);

    await changeBtn.tap();
    await expect(page.getByTestId('new-sketch-panel')).toContainText('Change sketch plane');
    await page.getByTestId('new-sketch-plane-xz').tap();
    await expect(planeBtn).toHaveAttribute('data-plane-label', /XZ Plane/);

    await page.getByTestId('rail-undo').tap();
    await expect(planeBtn).toHaveAttribute('data-plane-label', /Extrude 1/);
  });

  test('face-attached sketch after Join and Boolean Union keeps pre-merge bounds without Z teleport', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(90_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();

      // 1. Base leg (5 mm high).
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -80, dy: 50 });
      await driver.tap({ dx: 80, dy: -50 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await waitForKernel(page);
      await setExtrudeDepth(page, 5, 'mouse');
      await expect(page.getByTestId('extrude-apply')).toBeEnabled();
      await applyExtrudeAndClose(page);
      await expectTopZ(harness, 4.9);

      const baseShape = (await harness.readHarnessState()).model?.shapes[0];
      if (!baseShape) throw new Error('Expected base shape');
      const baseBox = baseShape.boundingBoxMm;

      // 2. Upright leg joined onto Base (50 mm high -> L-bracket has Z=50 top face too).
      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -80, dy: 50 });
      await driver.tap({ dx: -55, dy: -50 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await setExtrudeDepth(page, 50, 'mouse');
      await page.getByTestId('extrude-op-add').click();
      await applyExtrudeAndClose(page);
      await expectTopZ(harness, 49.5);

      // 3. Pick Base top face (on right exposed shelf away from upright) and sketch a circle boss.
      await pickSelectMode(page, 'face');
      const snap = await harness.readHarnessState();
      const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
      if (!canvasBox) throw new Error('world-view-canvas missing boundingBox');
      const pt = projectWorldToScreen(
        {
          x: baseBox.min.x + (baseBox.max.x - baseBox.min.x) * 0.72,
          y: (baseBox.min.y + baseBox.max.y) / 2,
          z: baseBox.max.z,
        },
        snap.camera,
        { width: canvasBox.width, height: canvasBox.height },
      );
      await page.mouse.click(canvasBox.x + pt.x, canvasBox.y + pt.y);
      await page.keyboard.press('s');
      await expect(page.getByTestId('rail-sketch-plane')).toHaveAttribute(
        'data-plane-label',
        /Extrude 1/,
      );
      await expect(page.getByTestId('rail-sketch-plane')).toHaveAttribute(
        'data-plane-label',
        /top face/,
      );

      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 20, dy: 0 });
      await driver.tap({ dx: 45, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();

      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await setExtrudeDepth(page, 8, 'mouse');
      await page.getByTestId('extrude-op-new').click();
      await applyExtrudeAndClose(page);
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(2);

      // 4. Boolean Union the disc boss into the L-bracket and verify bounds stay at 0..50 Z.
      const doc = await harness.readDocument();
      const comp = doc.nodes[doc.activeComponentId];
      const bodyIds =
        comp?.kind === 'component'
          ? comp.childIds.filter((id) => doc.nodes[id]?.kind === 'body')
          : [];
      expect(bodyIds).toHaveLength(2);
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      await page.keyboard.press('b');
      await expect(page.getByTestId('boolean-panel')).toBeVisible();
      await page.getByTestId(`outliner-name-${bodyIds[0] ?? ''}`).click();
      await page.getByTestId(`outliner-name-${bodyIds[1] ?? ''}`).click();
      await expect(page.getByTestId('boolean-apply')).toBeEnabled();
      await page.getByTestId('boolean-apply').click();
      await expect(page.getByTestId('boolean-panel')).toHaveCount(0);

      await expect
        .poll(
          async () => {
            const m = (await harness.readHarnessState()).model;
            return m?.status === 'ok' ? m.shapes.length : 0;
          },
          { timeout: 60_000 },
        )
        .toBe(1);
      const merged = (await harness.readHarnessState()).model?.shapes[0];
      if (!merged) throw new Error('Expected merged shape');
      expect(merged.boundingBoxMm.min.z).toBeGreaterThan(-0.5);
      expect(merged.boundingBoxMm.min.z).toBeLessThan(0.5);
      expect(merged.boundingBoxMm.max.z).toBeGreaterThan(49.5);
      expect(merged.boundingBoxMm.max.z).toBeLessThan(50.5);
    } finally {
      await driver.dispose();
    }
  });
});
