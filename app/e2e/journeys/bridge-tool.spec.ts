import { expect, test, type Page } from '@playwright/test';
import type { BridgeFeature, ProjectDocument } from '@3da/core';
import { projectWorldToScreen } from '@3da/render';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  gotoApp,
  type HarnessClient,
  type InputDriver,
} from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';
import { setupBridgeScene } from '../frame-check/scenarios/bridge';

function findBridgeFeature(doc: ProjectDocument): BridgeFeature | undefined {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return undefined;
  return comp.features.find((f): f is BridgeFeature => f.kind === 'bridge');
}

async function tapWorldPoint(
  page: Page,
  harness: HarnessClient,
  driver: InputDriver,
  pt: { readonly x: number; readonly y: number; readonly z: number },
): Promise<void> {
  const camera = await settledCamera(() => harness.readHarnessState());
  const box = await page.getByTestId('world-view-canvas').boundingBox();
  if (!box) throw new Error('world-view-canvas missing boundingBox');
  const scr = projectWorldToScreen(pt, camera, { width: box.width, height: box.height });
  await driver.tap({ dx: scr.x - box.width / 2, dy: scr.y - box.height / 2 });
}

test.describe('Part mode Bridge tool', () => {
  test('desktop-mouse: face-center points, Result gating, live preview, Move recompute, Undo/Redo, .3da, re-edit + Fillet, missing node warning', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(150_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);

    try {
      await setupBridgeScene(page, harness, driver);

      // Opening Bridge auto-fills two visible points, shows live preview + chip, and leaves OK disabled until Result is picked.
      await page.getByTestId('rail-part-bridge').click();
      await expect(page.getByTestId('bridge-panel')).toBeVisible();
      await expect(page.getByTestId('bridge-node-chip-0')).not.toContainText('Pick node 1');
      await expect(page.getByTestId('bridge-node-chip-1')).not.toContainText('Pick node 2');
      await expect(page.getByTestId('bridge-length-chip')).toBeVisible();
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-tool-preview',
        'add',
        {
          timeout: 60_000,
        },
      );
      await expect(page.getByTestId('bridge-ok')).toBeDisabled();
      await page.screenshot({ path: testInfo.outputPath('built-bridge-desktop.png') });

      // Result: New body creates Bridge 1 body and returns to Select.
      await page.getByTestId('bridge-result-new').check();
      await expect(page.getByTestId('bridge-ok')).toBeEnabled();
      await page.getByTestId('bridge-ok').click();
      await expect(page.getByTestId('bridge-panel')).toHaveCount(0);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '3', {
        timeout: 60_000,
      });

      const docAfterCreate = await harness.readDocument();
      const createdBridge = findBridgeFeature(docAfterCreate);
      if (!createdBridge) throw new Error('Bridge feature missing after apply');
      const bridgeId = createdBridge.id;
      const shapesAfter = (await harness.readHarnessState()).model?.shapes ?? [];
      const beforeBridgeShape = shapesAfter.find((s) => s.featureId === bridgeId);
      if (!beforeBridgeShape) throw new Error('Bridge shape missing after apply');
      const initialMaxX = beforeBridgeShape.boundingBoxMm.max.x;
      const body2Shape = shapesAfter
        .filter((s) => s.featureId !== bridgeId)
        .sort((a, b) => b.boundingBoxMm.max.x - a.boundingBoxMm.max.x)[0];
      if (!body2Shape) throw new Error('Body 2 missing after create');
      const b2 = body2Shape.boundingBoxMm;
      const pt2 = { x: (b2.min.x + b2.max.x) / 2, y: (b2.min.y + b2.max.y) / 2, z: b2.max.z };

      // Move body 2 along X -> Bridge 1 span recomputes.
      await page.getByTestId('select-mode-body').click();
      await tapWorldPoint(page, harness, driver, pt2);
      await page.keyboard.press('g');
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await page.getByTestId('move-x').click();
      await enterNumericValue(page, 'mouse', '15', 'apply');
      await expect(page.getByTestId('move-panel')).toHaveCount(0);
      await expect
        .poll(
          async () => {
            const sh = (await harness.readHarnessState()).model?.shapes.find(
              (s) => s.featureId === bridgeId,
            );
            return (sh?.boundingBoxMm.max.x ?? initialMaxX) - initialMaxX;
          },
          { timeout: 60_000 },
        )
        .toBeGreaterThan(10);

      // Undo Move + Undo Bridge -> Redo restores.
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
        timeout: 60_000,
      });
      await page.keyboard.press('Control+y');
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '3', {
        timeout: 60_000,
      });

      // .3da export -> New project -> Import .3da preserves Bridge 1 cleanly.
      await page.getByTestId('bottom-files').click();
      const download = page.waitForEvent('download');
      await page.getByTestId('files-export-3da').click();
      const archivePath = testInfo.outputPath('bridge-roundtrip.3da');
      await (await download).saveAs(archivePath);
      if (!(await page.getByTestId('files-menu').isVisible())) {
        await page.getByTestId('bottom-files').click();
      }
      await page.getByTestId('files-new-project').click();
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '0', {
        timeout: 30_000,
      });
      await page.getByTestId('file-open-input').setInputFiles(archivePath);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '3', {
        timeout: 60_000,
      });

      // Reopen Bridge 1 from Features -> increase Width to 14 mm -> switch to Join both bodies -> applies cleanly.
      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId('features-panel')).toBeVisible();
      await page.getByTestId(`timeline-edit-${bridgeId}`).click();
      await expect(page.getByTestId('bridge-panel')).toBeVisible();
      await page.getByTestId('bridge-width').click();
      await enterNumericValue(page, 'mouse', '14', 'done');
      await page.getByTestId('bridge-result-join').check();
      await page.getByTestId('bridge-ok').click();
      await expect(page.getByTestId('bridge-panel')).toHaveCount(0);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
        timeout: 60_000,
      });

      // Open Sketch 2 via bottom tab in 3D view, pick & delete node -> back to Part -> Bridge keeps shape with warning & shows banner on re-edit.
      const docWithBridge = await harness.readDocument();
      const editedBridge = findBridgeFeature(docWithBridge);
      if (!editedBridge) throw new Error('Bridge feature missing before delete-node test');
      const sk2 = docWithBridge.nodes[editedBridge.nodeB.sketchId];
      expect(sk2?.kind).toBe('sketch');
      const sk2Name = sk2?.kind === 'sketch' ? sk2.name : 'Sketch 4';
      await page.getByTestId('bottom-tabs').getByRole('button', { name: sk2Name }).click();
      await page.getByTestId('rail-select').click();
      await tapWorldPoint(page, harness, driver, pt2);
      await page.keyboard.press('Delete');
      await expect
        .poll(
          async () => {
            const d = await harness.readDocument();
            const s = d.nodes[editedBridge.nodeB.sketchId];
            return s?.kind === 'sketch' ? Boolean(s.entities[editedBridge.nodeB.pointId]) : true;
          },
          { timeout: 15_000 },
        )
        .toBe(false);
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
        timeout: 60_000,
      });
      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId(`timeline-item-${bridgeId}`)).toHaveAttribute(
        'data-status',
        'warning',
        {
          timeout: 30_000,
        },
      );
      await page.getByTestId(`timeline-edit-${bridgeId}`).click();
      await expect(page.getByTestId('bridge-warning-banner')).toBeVisible();
    } finally {
      await driver.dispose();
    }
  });

  test('inner-screen-touch: opens bottom-sheet Bridge panel and creates New body bridge', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(150_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await setupBridgeScene(page, harness, driver);
      await page.getByTestId('rail-part-bridge').click();
      const panel = page.getByTestId('bridge-panel');
      await expect(panel).toBeVisible();
      const box = await panel.boundingBox();
      if (!box) throw new Error('Bridge bottom sheet missing bounding box');
      expect(box.y).toBeGreaterThan(250);
      expect(box.x + box.width).toBeLessThanOrEqual(368);
      const okBox = await page.getByTestId('bridge-ok').boundingBox();
      if (!okBox) throw new Error('Bridge OK missing bounding box');
      expect(okBox.y + okBox.height).toBeLessThanOrEqual(835);
      await page.getByTestId('bridge-result-new').check();
      await page.getByTestId('bridge-ok').click();
      await expect(panel).toHaveCount(0);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '3', {
        timeout: 60_000,
      });
    } finally {
      await driver.dispose();
    }
  });
});
