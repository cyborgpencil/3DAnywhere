import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  type InputDriver,
  gotoApp,
} from '../drivers';
import { KERNEL_WAIT_MS, waitForKernel } from './matrix/places';

function componentFeatures(doc: ProjectDocument) {
  const comp = doc.nodes[doc.activeComponentId];
  return comp?.kind === 'component' ? comp.features : [];
}

async function drawRectAndEnterPart(
  page: Page,
  driver: InputDriver,
  p1: { readonly dx: number; readonly dy: number },
  p2: { readonly dx: number; readonly dy: number },
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap(p1);
  await driver.tap(p2);
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.rect').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
}

test.describe('Extrude panel v2 desktop journey', () => {
  test('tool-body preview tones, Enter applies & closes with Select active, Esc discards, and double-click re-edits', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse Extrude panel v2 journey.');
    test.setTimeout(KERNEL_WAIT_MS);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      await drawRectAndEnterPart(page, driver, { dx: -80, dy: 60 }, { dx: 80, dy: -60 });
      await page.getByTestId('rail-part-extrude').click();
      await waitForKernel(page);
      await expect(page.getByTestId('extrude-panel')).toBeVisible();

      const canvas = page.getByTestId('world-view-canvas');
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
      await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '1', { timeout: 60_000 });

      await page.getByTestId('extrude-distance').click();
      await enterNumericValue(page, driver.kind, '18', 'apply');
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('rail-part-extrude')).toHaveAttribute('aria-pressed', 'false');
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
      await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '0');
      await expect(canvas).toHaveAttribute('data-solid-count', '1', { timeout: 60_000 });

      const afterFirst = await harness.readDocument();
      const features1 = componentFeatures(afterFirst);
      expect(features1).toHaveLength(1);
      const firstId = features1[0]?.id ?? '';
      expect(firstId).not.toBe('');

      // Double-clicking the timeline row reopens Extrude with the stored depth.
      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId(`timeline-item-${firstId}`)).toBeVisible();
      await page.getByTestId(`timeline-item-${firstId}`).dblclick();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await expect(page.getByTestId('extrude-distance')).toContainText('18.00');
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');

      // Double-clicking the body in the 3D view while Select is active reopens Extrude.
      await page.getByTestId('view-cube-fit').click();
      await page.waitForTimeout(400);
      const selectBox = await page.getByTestId('model-select-layer').boundingBox();
      if (!selectBox) throw new Error('missing model-select-layer');
      await page.mouse.dblclick(
        selectBox.x + selectBox.width / 2,
        selectBox.y + selectBox.height / 2,
      );
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await expect(page.getByTestId('extrude-distance')).toContainText('18.00');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

      // Second sketch: Result Cut switches tool-body preview tone to remove, Enter commits.
      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
      await drawRectAndEnterPart(page, driver, { dx: -30, dy: 20 }, { dx: 30, dy: -20 });
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
      await page.getByTestId('extrude-op-cut').click();
      await expect(canvas).toHaveAttribute('data-tool-preview', 'remove', { timeout: 60_000 });
      await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '1', { timeout: 60_000 });

      await page.getByTestId('extrude-distance').focus();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
      await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '0');
      expect(componentFeatures(await harness.readDocument())).toHaveLength(2);

      // Opening Extrude again and pressing Esc leaves no new timeline row.
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
      expect(componentFeatures(await harness.readDocument())).toHaveLength(2);
    } finally {
      await driver.dispose();
    }
  });
});
