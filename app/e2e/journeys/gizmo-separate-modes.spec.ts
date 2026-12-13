import { expect, test, type Page } from '@playwright/test';
import type { MoveFeature, ProjectDocument } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  gotoApp,
  type HarnessClient,
  type InputDriver,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

function moveFeatures(doc: ProjectDocument): MoveFeature[] {
  const comp = doc.nodes[doc.activeComponentId];
  const features = comp?.kind === 'component' ? comp.features : [];
  return features.filter((f): f is MoveFeature => f.kind === 'move');
}

function readModelBodyIds(doc: ProjectDocument): string[] {
  return Object.values(doc.nodes)
    .filter((node) => node.kind === 'body')
    .map((node) => node.id);
}

async function setupTwoBoxesInPart(
  page: Page,
  harness: HarnessClient,
  driver: InputDriver,
): Promise<readonly [string, string]> {
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();

  // First box: [0..20, 0..20, 0..20]
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -160, dy: -60 });
  await driver.tap({ dx: -60, dy: 40 });
  await page.getByTestId('tool-popup-apply').click();

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });

  await page.getByTestId('rail-part-extrude').click();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

  // Second separate box on the right side
  await page.getByTestId('bottom-tab-add').click();
  await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
  await page.getByTestId('new-sketch-plane-xy').click();
  await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: 80, dy: -60 });
  await driver.tap({ dx: 180, dy: 40 });
  await page.getByTestId('tool-popup-apply').click();

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await page.getByTestId('extrude-op-new').click();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
    timeout: 60_000,
  });

  const ids = readModelBodyIds(await harness.readDocument());
  const [body1, body2] = ids;
  if (!body1 || !body2) throw new Error(`Expected 2 bodies, got ${String(ids.length)}`);
  return [body1, body2];
}

test.describe('Separated Move / Rotate / Scale gizmos and persistent Transform panel', () => {
  test('switches modes via Right Rail & panel tabs, commits uniform scale, auto-applies on body switch, and fits inner screen', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'inner-screen-pen',
      'Covered on desktop-mouse and inner-screen-touch.',
    );
    test.setTimeout(180_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      const [body1Id, body2Id] = await setupTwoBoxesInPart(page, harness, driver);

      // Select Body 1 in Outliner and open Scale directly via Right Rail Scale button
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      await page.getByTestId(`outliner-name-${body1Id}`).click();
      await page.getByTestId('outliner-close').click();
      await page.getByTestId('rail-scale').click();
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute(
        'data-gizmo-mode',
        'scale',
      );
      await expect(page.getByTestId('move-sx')).toBeVisible();
      await expect(page.getByTestId('move-x')).toHaveCount(0);
      await expect(page.getByTestId('move-rx')).toHaveCount(0);

      // Inner-screen touch checks: panel clears center crease (<376px) and Uniform / Tab buttons >= 44px
      if (testInfo.project.name === 'inner-screen-touch') {
        const panelBox = await page.getByTestId('move-panel').boundingBox();
        const tabBox = await page.getByTestId('move-mode-move').boundingBox();
        const uniformBox = await page.getByTestId('move-scale-uniform').boundingBox();
        if (!panelBox || !tabBox || !uniformBox) throw new Error('Transform panel boxes missing');
        expect(panelBox.x + panelBox.width).toBeLessThan(376);
        expect(tabBox.height).toBeGreaterThanOrEqual(44);
        expect(uniformBox.height).toBeGreaterThanOrEqual(44);
      }

      // ? help popover opens cleanly inside Transform panel
      await page.getByTestId('transform-help-mode').click();
      await expect(page.getByTestId('opt-help-popover')).toBeVisible();
      await page.getByTestId('opt-help-close').click();

      // Switch to Rotate mode via Right Rail, then Move via panel tab
      await page.getByTestId('rail-rotate').click();
      await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute(
        'data-gizmo-mode',
        'rotate',
      );
      await expect(page.getByTestId('move-rx')).toBeVisible();
      await expect(page.getByTestId('move-sx')).toHaveCount(0);

      await page.getByTestId('move-mode-move').click();
      await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute('data-gizmo-mode', 'move');
      await expect(page.getByTestId('move-x')).toBeVisible();

      // Enter X = 25.4 mm, toggle mm -> in live and confirm 1.00 in readout
      await page.getByTestId('move-x').click();
      await enterNumericValue(page, driver.kind, '25.4', 'done');
      await page.getByTestId('rail-units-toggle').click();
      await expect(page.getByTestId('move-x')).toContainText('1.00');
      await expect(page.getByTestId('move-x')).toContainText('in');
      await page.getByTestId('rail-units-toggle').click();
      await expect(page.getByTestId('move-x')).toContainText('25.40');

      // Persistent Transform across body switch: click Body 2 in Outliner while Transform stays open!
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      await page.getByTestId(`outliner-name-${body2Id}`).click();
      await page.getByTestId('outliner-close').click();

      // Panel stays open in Move mode on Extrude 2 with reset deltas, while Extrude 1's move auto-applied!
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await expect(page.getByTestId('transform-target-pill')).toContainText('Extrude 2');
      await expect(page.getByTestId('move-x')).toContainText('0.00');
      await expect
        .poll(async () => moveFeatures(await harness.readDocument()).length, {
          timeout: 15_000,
        })
        .toBe(1);
      const afterSwitchRows = moveFeatures(await harness.readDocument());
      expect(afterSwitchRows).toHaveLength(1);
      expect(afterSwitchRows[0]?.deltaMm.x).toBeCloseTo(25.4, 2);

      // Now switch to Scale tab on Body 2, enter 1.5x (Uniform ON), confirm cyan preview & OK commit
      await page.getByTestId('move-mode-scale').click();
      await page.getByTestId('move-sx').click();
      await enterNumericValue(page, driver.kind, '1.5', 'done');
      await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute('data-scale-x', '1.5');
      await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute('data-scale-y', '1.5');
      await page.getByTestId('move-apply').click();
      await expect(page.getByTestId('move-panel')).toHaveCount(0);

      const finalRows = moveFeatures(await harness.readDocument());
      expect(finalRows).toHaveLength(2);
      expect(finalRows[1]?.scale).toEqual({ x: 1.5, y: 1.5, z: 1.5 });
      expect(finalRows[1]?.name).toContain('Scale');

      // Reopen Transform and click empty canvas corner -> panel stays open with No selection; Close dismisses
      await page.getByTestId('rail-move').click();
      await expect(page.getByTestId('move-panel')).toBeVisible();
      const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
      if (!canvasBox) throw new Error('world-view-canvas box missing');
      await page.mouse.click(canvasBox.x + canvasBox.width - 140, canvasBox.y + 80);
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await expect(page.getByTestId('transform-empty-note')).toBeVisible();
      await page.getByTestId('move-close').click();
      await expect(page.getByTestId('move-panel')).toHaveCount(0);
    } finally {
      await driver.dispose();
    }
  });
});
