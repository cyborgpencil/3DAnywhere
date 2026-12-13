import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  gotoApp,
  type HarnessClient,
  type InputDriver,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function seedExtrudeAndHole(
  page: Page,
  harness: HarnessClient,
  driver: InputDriver,
  isInnerScreen: boolean,
): Promise<{
  readonly extrudeId: string;
  readonly holeId: string;
  readonly volBoxMm3: number;
  readonly volHoledMm3: number;
}> {
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();

  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -90, dy: 65 });
  await driver.tap({ dx: 90, dy: -65 });
  await page.getByTestId('tool-popup-apply').click();

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await waitForKernel(page);
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
    timeout: 60_000,
  });
  const volBoxMm3 = (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0;
  expect(volBoxMm3).toBeGreaterThan(100);

  await page.getByTestId('rail-part-hole').click();
  await expect(page.getByTestId('hole-panel')).toBeVisible();
  const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
  if (!canvasBox) throw new Error('Missing world-view-canvas');
  const hx = canvasBox.x + canvasBox.width / 2 + (isInnerScreen ? 95 : 0);
  const hy = canvasBox.y + canvasBox.height / 2 - 20;
  await page.mouse.click(hx, hy);
  await page.getByTestId('hole-apply').click();
  await expect(page.getByTestId('hole-panel')).toHaveCount(0, { timeout: 60_000 });

  await expect
    .poll(
      async () => {
        const doc = await harness.readDocument();
        const comp = doc.nodes[doc.activeComponentId];
        return comp?.kind === 'component' ? comp.features.length : 0;
      },
      { timeout: 30_000 },
    )
    .toBe(2);

  await expect
    .poll(async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? volBoxMm3, {
      timeout: 60_000,
    })
    .toBeLessThan(volBoxMm3 - 10);

  const volHoledMm3 = (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0;
  const doc = await harness.readDocument();
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') {
    throw new Error('Expected active component node');
  }
  const firstFeature = comp.features[0];
  const secondFeature = comp.features[1];
  if (!firstFeature || !secondFeature) {
    throw new Error('Expected 2 features (Extrude + Hole)');
  }
  return {
    extrudeId: firstFeature.id,
    holeId: secondFeature.id,
    volBoxMm3,
    volHoledMm3,
  };
}

async function touchLongPressLocator(page: Page, locator: Locator, holdMs = 520): Promise<void> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Cannot touch-hold element without boundingBox');
  const cx = Math.round(box.x + box.width / 2);
  const cy = Math.round(box.y + box.height / 2);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: cx, y: cy, id: 17, radiusX: 4, radiusY: 4, force: 1 }],
    });
    await page.waitForTimeout(holdMs);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await cdp.detach();
  }
}

function assertClearOfCrease(box: { readonly x: number; readonly width: number }): void {
  const left = box.x;
  const right = box.x + box.width;
  const clearsLeftHalf = right <= 376 - 6;
  const clearsRightHalf = left >= 376 + 6;
  expect(clearsLeftHalf || clearsRightHalf).toBe(true);
}

test.describe('Feature hold/right-click popup window & delete features', () => {
  test('opens feature popup via right-click, ... button, and touch hold; renames; deletes leaf & upstream features with rebuild & Undo/Redo', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'inner-screen-pen',
      'Covered on desktop-mouse and inner-screen-touch.',
    );
    test.setTimeout(300_000);

    const isInner = testInfo.project.name === 'inner-screen-touch';
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      const { extrudeId, holeId, volBoxMm3, volHoledMm3 } = await seedExtrudeAndHole(
        page,
        harness,
        driver,
        isInner,
      );

      if (!isInner) {
        // Desktop: open Features panel -> test "..." trigger + right-click trigger
        await page.getByTestId('rail-features').click();
        await expect(page.getByTestId('features-panel')).toBeVisible();

        await page.getByTestId(`timeline-more-${holeId}`).click({ force: true });
        await expect(page.getByTestId('feature-action-popup')).toBeVisible();
        await expect(page.getByTestId('feature-popup-title')).toHaveText('Hole 1');
        await expect(page.getByTestId('feature-popup-kind')).toHaveText('Hole');
        await expect(page.getByTestId('feature-popup-edit')).toBeVisible();
        await expect(page.getByTestId('feature-popup-rename')).toBeVisible();
        await expect(page.getByTestId('feature-popup-suppress')).toBeVisible();
        await expect(page.getByTestId('feature-popup-delete')).toBeVisible();

        // Inline Rename -> Mount Hole
        await page.getByTestId('feature-popup-rename').click();
        await page.getByTestId('feature-popup-rename-input').fill('Mount Hole');
        await page.getByTestId('feature-popup-rename-save').click();
        await expect(page.getByTestId(`timeline-name-${holeId}`)).toContainText('Mount Hole');
        await expect(page.getByTestId(`bottom-timeline-chip-${holeId}`)).toContainText(
          'Mount Hole',
        );

        // Right-click on bottom timeline pill opens the same popup
        await page.getByTestId('features-close').click();
        await page.getByTestId(`bottom-timeline-chip-${holeId}`).click({ button: 'right' });
        await expect(page.getByTestId('feature-action-popup')).toBeVisible();
        await expect(page.getByTestId('feature-popup-title')).toHaveText('Mount Hole');

        // Delete leaf Mount Hole -> immediate removal, toast, geometry rebuild to solid box
        await page.getByTestId('feature-popup-delete').click();
        await expect(page.getByTestId(`bottom-timeline-chip-${holeId}`)).toHaveCount(0);
        await expect(page.getByTestId('toast-bar')).toContainText('Deleted "Mount Hole"');
        await expect
          .poll(async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0, {
            timeout: 60_000,
          })
          .toBeGreaterThan(volHoledMm3 + 10);

        // Undo restores Mount Hole & holed volume; Redo re-deletes; Undo restores again
        await page.getByTestId('rail-undo').click();
        await expect(page.getByTestId(`bottom-timeline-chip-${holeId}`)).toBeVisible();
        await expect
          .poll(
            async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? volBoxMm3,
            { timeout: 60_000 },
          )
          .toBeCloseTo(volHoledMm3, 1);

        await page.getByTestId('rail-redo').click();
        await expect(page.getByTestId(`bottom-timeline-chip-${holeId}`)).toHaveCount(0);

        await page.getByTestId('rail-undo').click();
        await expect(page.getByTestId(`bottom-timeline-chip-${holeId}`)).toBeVisible();

        // Trigger Delete on upstream Extrude 1 -> confirmation lists dependent Mount Hole
        await page.getByTestId(`bottom-timeline-chip-${extrudeId}`).click({ button: 'right' });
        await page.getByTestId('feature-popup-delete').click();
        await expect(page.getByTestId('delete-feature-confirm-dialog')).toBeVisible();
        await expect(page.getByTestId('delete-feature-confirm-dialog')).toContainText('Mount Hole');

        // Cancel preserves both
        await page.getByTestId('delete-feature-confirm-dialog-cancel').click();
        await expect(page.getByTestId('delete-feature-confirm-dialog')).toHaveCount(0);
        await expect(page.getByTestId(`bottom-timeline-chip-${extrudeId}`)).toBeVisible();

        // Confirm removes Extrude 1 via Delete key / button, Undo restores it
        await page.getByTestId(`bottom-timeline-chip-${extrudeId}`).focus();
        await page.keyboard.press('Delete');
        await expect(page.getByTestId('delete-feature-confirm-dialog')).toBeVisible();
        await page.getByTestId('delete-feature-confirm-btn').click();
        await expect(page.getByTestId(`bottom-timeline-chip-${extrudeId}`)).toHaveCount(0);
        await page.getByTestId('rail-undo').click();
        await expect(page.getByTestId(`bottom-timeline-chip-${extrudeId}`)).toBeVisible();
        return;
      }

      // Inner-screen touch (752x835): 480 ms press-and-hold on bottom timeline & Features row
      await touchLongPressLocator(page, page.getByTestId(`bottom-timeline-chip-${holeId}`));
      await expect(page.getByTestId('feature-action-popup')).toBeVisible();
      const popupBox = await page.getByTestId('feature-action-popup').boundingBox();
      const editBox = await page.getByTestId('feature-popup-edit').boundingBox();
      const delBox = await page.getByTestId('feature-popup-delete').boundingBox();
      if (!popupBox || !editBox || !delBox) {
        throw new Error('Missing popup bounding boxes on inner screen');
      }
      assertClearOfCrease(popupBox);
      expect(editBox.height).toBeGreaterThanOrEqual(44);
      expect(delBox.height).toBeGreaterThanOrEqual(44);

      // Dismiss and check long-press inside Features panel
      await page.getByTestId('feature-popup-close').click();
      await expect(page.getByTestId('feature-action-popup')).toHaveCount(0);
      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId('features-panel')).toBeVisible();
      await touchLongPressLocator(page, page.getByTestId(`timeline-item-${extrudeId}`));
      await expect(page.getByTestId('feature-action-popup')).toBeVisible();
      const featPopupBox = await page.getByTestId('feature-action-popup').boundingBox();
      if (!featPopupBox) throw new Error('Missing Features popup box');
      assertClearOfCrease(featPopupBox);

      // Tap Delete on upstream Extrude 1 -> confirm dialog stays clear of fold crease with >= 44 px buttons
      await page.getByTestId('feature-popup-delete').click();
      await expect(page.getByTestId('delete-feature-confirm-dialog')).toBeVisible();
      const confirmBox = await page.getByTestId('delete-feature-confirm-dialog').boundingBox();
      const confirmBtnBox = await page.getByTestId('delete-feature-confirm-btn').boundingBox();
      if (!confirmBox || !confirmBtnBox) throw new Error('Missing confirm dialog boxes');
      assertClearOfCrease(confirmBox);
      expect(confirmBtnBox.height).toBeGreaterThanOrEqual(44);
      await page.getByTestId('delete-feature-confirm-dialog-cancel').click();
      await page.getByTestId('features-close').click();

      // Long-press leaf Hole 1 -> Delete -> rebuilt without hole -> Undo restores
      await touchLongPressLocator(page, page.getByTestId(`bottom-timeline-chip-${holeId}`));
      await expect(page.getByTestId('feature-action-popup')).toBeVisible();
      await page.getByTestId('feature-popup-delete').click();
      await expect(page.getByTestId(`bottom-timeline-chip-${holeId}`)).toHaveCount(0);
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0, {
          timeout: 60_000,
        })
        .toBeGreaterThan(volHoledMm3 + 10);

      await page.getByTestId('rail-undo').click();
      await expect(page.getByTestId(`bottom-timeline-chip-${holeId}`)).toBeVisible();
    } finally {
      await driver.dispose();
    }
  });
});
