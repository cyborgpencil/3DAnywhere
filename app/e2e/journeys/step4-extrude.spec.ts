import { expect, test, type Page } from '@playwright/test';
import type { Feature, ProjectDocument } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  expectV2Screenshot,
  setExtrudeDepth,
  type HarnessClient,
} from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

function distanceOf(feature: Feature | undefined): number | undefined {
  return feature !== undefined && (feature.kind === 'extrude' || feature.kind === 'cut')
    ? feature.distanceMm
    : undefined;
}

function featureCount(doc: ProjectDocument): number {
  const comp = doc.nodes[doc.activeComponentId];
  return comp?.kind === 'component' ? comp.features.length : -1;
}

async function expectVolumes(harness: HarnessClient, volumes: readonly number[]): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status !== 'ok' || model.shapes.length !== volumes.length) return false;
        return model.shapes.every((shape, i) => {
          const want = volumes[i] ?? 0;
          return Math.abs(shape.volumeMm3 - want) <= Math.max(1, want * 0.005);
        });
      },
      { timeout: 60_000 },
    )
    .toBe(true);
}

async function expectSolidCount(page: Page, count: number): Promise<void> {
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
    'data-solid-count',
    String(count),
    { timeout: 60_000 },
  );
}

async function expectSolidXRange(
  harness: HarnessClient,
  minX: number,
  maxX: number,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const shape = (await harness.readHarnessState()).model?.shapes[0];
        if (!shape) return false;
        return (
          Math.abs(shape.boundingBoxMm.min.x - minX) <= 0.5 &&
          Math.abs(shape.boundingBoxMm.max.x - maxX) <= 0.5
        );
      },
      { timeout: 60_000 },
    )
    .toBe(true);
}

async function verifyDesktopMoveGizmo(page: Page, harness: HarnessClient): Promise<void> {
  // Select the fitted solid at canvas center; Move tool becomes enabled.
  const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
  if (!canvasBox) throw new Error('world-view-canvas missing boundingBox');
  await page.mouse.click(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
  await expect(page.getByTestId('rail-move')).toBeEnabled();

  // Open Move via G shortcut, verify panel + gizmo + top pill.
  await page.keyboard.press('g');
  await expect(page.getByTestId('move-panel')).toBeVisible();
  await expect(page.getByTestId('move-gizmo-layer')).toBeVisible();
  await expect(page.getByTestId('status-pill')).toContainText('Move');
  await expect(page.getByTestId('status-pill')).toContainText('drag an arrow or type a value');

  // Drag the X arrow along its screen direction, verify live readout chip, then Esc cancels.
  const layer = page.getByTestId('move-gizmo-layer');
  const layerBox = await layer.boundingBox();
  if (!layerBox) throw new Error('move-gizmo-layer missing boundingBox');
  const ox = Number(await layer.getAttribute('data-center-x'));
  const oy = Number(await layer.getAttribute('data-center-y'));
  const tx = Number(await layer.getAttribute('data-x-tip-x'));
  const ty = Number(await layer.getAttribute('data-x-tip-y'));
  const dirLen = Math.hypot(tx - ox, ty - oy);
  expect(dirLen).toBeGreaterThan(20);
  const ux = (tx - ox) / dirLen;
  const uy = (ty - oy) / dirLen;
  const startX = layerBox.x + ox + (tx - ox) * 0.72;
  const startY = layerBox.y + oy + (ty - oy) * 0.72;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + ux * 60, startY + uy * 60, { steps: 6 });
  await expect(layer).toHaveAttribute('data-gizmo-dragging', 'axis-x');
  await expect(page.getByTestId('move-readout-chip')).toBeVisible();
  await expect(page.getByTestId('move-readout-chip')).toContainText('snap 1 mm');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(layer).toHaveAttribute('data-gizmo-dragging', '');
  await expect(page.getByTestId('move-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('move-panel')).toHaveCount(0);
  expect(featureCount(await harness.readDocument())).toBe(1);

  // Re-open Move with G, type 20 in focused X field, Enter commits Move 1 (+20 mm on X).
  await page.keyboard.press('g');
  await expect(page.getByTestId('move-panel')).toBeVisible();
  await expect(page.getByTestId('move-x')).toBeFocused();
  await page.keyboard.press('2');
  await page.keyboard.press('0');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('move-panel')).toHaveCount(0);
  await expect.poll(async () => featureCount(await harness.readDocument())).toBe(2);
  await expectVolumes(harness, [30 * 20 * 10]);
  await expectSolidXRange(harness, 20, 50);

  // Ctrl+Z undoes Move 1 and restores original X bounds; Ctrl+Y redoes; Ctrl+Z restores for rest of test.
  await page.keyboard.press('Control+z');
  await expect.poll(async () => featureCount(await harness.readDocument())).toBe(1);
  await expectSolidXRange(harness, 0, 30);

  await page.keyboard.press('Control+y');
  await expect.poll(async () => featureCount(await harness.readDocument())).toBe(2);
  await expectSolidXRange(harness, 20, 50);

  await page.keyboard.press('Control+z');
  await expect.poll(async () => featureCount(await harness.readDocument())).toBe(1);
  await expectSolidXRange(harness, 0, 30);

  // Clear solid selection by clicking empty viewport space so subsequent Look-at checks target origin.
  await page.mouse.click(canvasBox.x + canvasBox.width - 200, canvasBox.y + 120);
  // Move stays enabled with nothing selected; it says "Select something to move" (move.spec.ts).
  await expect(page.getByTestId('move-gizmo-layer')).toHaveCount(0);
}

test.describe('step 4 extrude and timeline journey', () => {
  test('extrudes a rectangle, checks Back to Sketch, undo/Ctrl+Z/New project, edit, rollback, and suppress', async ({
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

      await page.getByTestId('rail-tool-sketch.rect').click();
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Sketch 1 · Rectangle');
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 120, dy: -80 });
      await expectV2Screenshot(page, 'sketch-rect-dialog.png');
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-tool-sketch.rect').click();

      await page.getByTestId('mode-dropdown').click();

      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await waitForKernel(page);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('rail-part-extrude')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Part 1 · Extrude', {
        timeout: 5000,
      });
      await expect(page.getByTestId('world-view-canvas')).toBeVisible();
      await expect(page.getByTestId('view-cube-face-front')).toHaveText('FRONT');
      await expect(page.getByTestId('view-cube-face-right')).toHaveText('RIGHT');
      await expect(page.getByTestId('view-cube-face-top')).toHaveText('TOP');
      await expect(page.getByTestId('view-cube-face-back')).toHaveCount(0);
      await expect(page.getByTestId('extrude-distance')).toContainText('10.00');
      await expect(page.getByTestId('extrude-result')).toHaveCount(0);
      await expect(page.getByTestId('extrude-direction-flip')).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      await page.getByTestId('extrude-direction-flip').click();
      await expect(page.getByTestId('extrude-direction-flip')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await page.getByTestId('extrude-direction-flip').click();
      await expect(page.getByTestId('extrude-direction-flip')).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      await expect(page.getByTestId('extrude-apply')).toBeEnabled();
      await expectV2Screenshot(page, 'part-extrude-dialog.png');

      if (testInfo.project.name === 'desktop-mouse') {
        await page.getByTestId('extrude-distance').focus();
        await expect(page.getByTestId('extrude-distance')).toBeFocused();
        await page.keyboard.press('Enter');
      } else {
        await page.getByTestId('extrude-apply').click();
      }
      await expect(page.getByTestId('status-pill')).toContainText('Extrude applied');
      // Owner decision 2026-12-04: the panel stays open after apply and Select is the tool.
      await expect(page.getByTestId('extrude-panel')).toHaveAttribute('data-applied', 'true');
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('rail-part-extrude')).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByTestId('extrude-apply')).toContainText('Update');
      await expect(page.getByTestId('extrude-cancel')).toContainText('Close');
      await page.getByTestId('extrude-cancel').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

      const afterApply = await harness.readDocument();
      const component = afterApply.nodes[afterApply.activeComponentId];
      expect(component?.kind).toBe('component');
      const features = component?.kind === 'component' ? component.features : [];
      expect(features.length).toBe(1);
      expect(features[0]?.kind).toBe('extrude');
      expect(distanceOf(features[0])).toBe(10);
      const featureId = features[0]?.id ?? '';
      expect(featureId).not.toBe('');
      await expectVolumes(harness, [30 * 20 * 10]);
      await expectSolidCount(page, 1);

      await page.getByTestId('view-cube-fit').click();
      const fittedSolid = await settledCamera(() => harness.readHarnessState());
      expect(fittedSolid.target.x).toBeGreaterThanOrEqual(10);
      expect(fittedSolid.target.x).toBeLessThanOrEqual(20);
      expect(fittedSolid.target.y).toBeGreaterThanOrEqual(5);
      expect(fittedSolid.target.y).toBeLessThanOrEqual(15);
      expect(fittedSolid.target.z).toBeGreaterThanOrEqual(2);
      expect(fittedSolid.target.z).toBeLessThanOrEqual(8);
      expect(fittedSolid.zoom).toBeGreaterThanOrEqual(2);
      expect(fittedSolid.zoom).toBeLessThanOrEqual(5);

      if (testInfo.project.name === 'desktop-mouse') {
        await verifyDesktopMoveGizmo(page, harness);
      }

      // Undo / Redo (plus desktop Ctrl+Z vs Undo button parity).
      await page.getByTestId('rail-undo').click();
      await expect.poll(async () => featureCount(await harness.readDocument())).toBe(0);
      await expectVolumes(harness, []);
      await expectSolidCount(page, 0);
      const docAfterUndoButton = await harness.readDocument();

      await page.getByTestId('rail-redo').click();
      await expectVolumes(harness, [30 * 20 * 10]);
      await expectSolidCount(page, 1);

      if (testInfo.project.name === 'desktop-mouse') {
        await page.keyboard.press('Control+z');
        await expect.poll(async () => featureCount(await harness.readDocument())).toBe(0);
        expect(await harness.readDocument()).toEqual(docAfterUndoButton);
        await expectVolumes(harness, []);
        await expectSolidCount(page, 0);

        await page.keyboard.press('Control+y');
        await expectVolumes(harness, [30 * 20 * 10]);
        await expectSolidCount(page, 1);

        await page.keyboard.press('Control+z');
        expect(await harness.readDocument()).toEqual(docAfterUndoButton);
        await page.keyboard.press('Control+Shift+Z');
        await expectVolumes(harness, [30 * 20 * 10]);
        await expectSolidCount(page, 1);
      }

      // Back to Sketch hides the 3D view; Look at… keeps it hidden; Part mode brings it back.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-sketch').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Top/);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      await expect(page.getByTestId('world-view-canvas')).toBeHidden();
      await page.getByTestId('view-cube-look-at').click();
      await expect(page.getByTestId('status-pill')).toContainText('Looking at origin');
      await expect(page.getByTestId('world-view-canvas')).toBeHidden();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('world-view-canvas')).toBeVisible();
      await expect(page.getByTestId('view-cube-face-front')).toHaveText('FRONT');
      await expect(page.getByTestId('view-cube-face-right')).toHaveText('RIGHT');
      await expect(page.getByTestId('view-cube-face-top')).toHaveText('TOP');
      await expect(page.getByTestId('view-cube-face-back')).toHaveCount(0);

      // Timeline edit, rollback, and suppress.
      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId('features-panel')).toBeVisible();
      await expect(page.getByTestId('timeline-strip')).toBeVisible();

      await page.getByTestId(`timeline-edit-${featureId}`).click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      if (testInfo.project.name === 'desktop-mouse') {
        await expect(page.getByTestId('extrude-distance')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByTestId('extrude-direction-one-side')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByTestId('extrude-direction-both')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByTestId('extrude-direction-flip')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByTestId('extrude-cancel')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByTestId('extrude-apply')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByTestId('extrude-distance')).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(page.getByTestId('extrude-apply')).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(page.getByTestId('extrude-cancel')).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(page.getByTestId('extrude-direction-flip')).toBeFocused();
        await page.getByTestId('extrude-distance').click();
        await expect(page.getByTestId('extrude-distance-input')).toBeFocused();
        await enterNumericValue(page, driver.kind, '20', 'apply');
      } else {
        await setExtrudeDepth(page, 20, driver.kind);
        await page.getByTestId('extrude-apply').click();
      }
      // Owner decision 2026-12-04: the panel stays open after apply and Select is the tool.
      await expect(page.getByTestId('extrude-panel')).toHaveAttribute('data-applied', 'true');
      await page.getByTestId('extrude-cancel').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      const afterEdit = await harness.readDocument();
      const edited = afterEdit.nodes[afterEdit.activeComponentId];
      const editedFeatures = edited?.kind === 'component' ? edited.features : [];
      expect(distanceOf(editedFeatures[0])).toBe(20);

      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId('timeline-strip')).toBeVisible();
      await page.getByTestId(`timeline-rollback-${featureId}`).click();
      const afterRollback = await harness.readDocument();
      const rolled = afterRollback.nodes[afterRollback.activeComponentId];
      expect(rolled?.kind === 'component' ? rolled.rollback : null).toEqual({
        mode: 'after',
        featureId,
      });
      await page.getByTestId('timeline-rollback-end').click();

      await page.getByTestId(`timeline-suppress-${featureId}`).click();
      const afterSuppress = await harness.readDocument();
      const suppressed = afterSuppress.nodes[afterSuppress.activeComponentId];
      const suppressedFeatures = suppressed?.kind === 'component' ? suppressed.features : [];
      expect(suppressedFeatures[0]?.suppressed).toBe(true);

      // New project clears the solid.
      await page.getByTestId('bottom-files').click();
      await page.getByTestId('files-new-project').click();
      await expect.poll(async () => featureCount(await harness.readDocument())).toBe(0);
      await expectVolumes(harness, []);
      await expectSolidCount(page, 0);
    } finally {
      await driver.dispose();
    }
  });
});
