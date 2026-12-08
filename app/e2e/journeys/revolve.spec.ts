import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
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

function componentFeatures(doc: ProjectDocument) {
  const comp = doc.nodes[doc.activeComponentId];
  return comp?.kind === 'component' ? comp.features : [];
}

async function expectRevolveVolume(
  harness: HarnessClient,
  expectedMm3: number,
  tolerance = 0.005,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status !== 'ok' || model.shapes.length !== 1) return false;
        const vol = model.shapes[0]?.volumeMm3 ?? 0;
        return Math.abs(vol - expectedMm3) / expectedMm3 <= tolerance;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
}

async function drawOffAxisRectAndEnterPart(
  page: Page,
  driver: InputDriver,
  p1: { readonly dx: number; readonly dy: number },
  p2: { readonly dx: number; readonly dy: number },
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap(p1);
  await driver.tap(p2);
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
}

/** Finds a canvas screen point hovering the revolved body (off-axis revolve has a hole at origin). */
async function findHoveredBodyPoint(
  page: Page,
): Promise<{ readonly x: number; readonly y: number }> {
  const canvas = page.getByTestId('world-view-canvas');
  const box = await page.getByTestId('model-select-layer').boundingBox();
  if (!box) throw new Error('missing model-select-layer');
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  for (const r of [0, 35, 65, 95, 130]) {
    for (const [dx, dy] of r === 0
      ? [[0, 0]]
      : [
          [r, 0],
          [-r, 0],
          [0, r],
          [0, -r],
          [r, r],
          [-r, -r],
          [r, -r],
          [-r, r],
        ]) {
      const x = cx + (dx ?? 0);
      const y = cy + (dy ?? 0);
      await page.mouse.move(x, y);
      if ((await canvas.getAttribute('data-hover-kind')) === 'body') return { x, y };
    }
  }
  throw new Error('Could not find revolved body hover point on canvas');
}

async function verifyRevolveUndoRedo(page: Page, harness: HarnessClient): Promise<void> {
  await page.keyboard.press('Control+z');
  await expect
    .poll(async () => componentFeatures(await harness.readDocument()).length, { timeout: 60_000 })
    .toBe(0);
  await page.keyboard.press('Control+y');
  await expectRevolveVolume(harness, 8000 * Math.PI);
}

async function verifyRevolveDoubleClickReEdit(page: Page, featureId: string): Promise<void> {
  const canvas = page.getByTestId('world-view-canvas');
  await page.getByTestId('rail-features').click();
  await expect(page.getByTestId(`timeline-item-${featureId}`)).toBeVisible();
  await page.getByTestId(`timeline-item-${featureId}`).dblclick();
  await expect(page.getByTestId('revolve-panel')).toBeVisible();
  await expect(page.getByTestId('revolve-angle')).toContainText('180.00');
  await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('revolve-panel')).toHaveCount(0);
  await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
  await page.getByTestId('rail-features').click();

  await page.getByTestId('view-cube-fit').click();
  await page.waitForTimeout(400);
  const hit = await findHoveredBodyPoint(page);
  await page.mouse.dblclick(hit.x, hit.y);
  await expect(page.getByTestId('revolve-panel')).toBeVisible();
  await expect(page.getByTestId('revolve-angle')).toContainText('180.00');
  await page.getByTestId('revolve-angle').click();
  await enterNumericValue(page, 'mouse', 120, 'apply');
  await expect(page.getByTestId('revolve-panel')).toHaveCount(0);
  await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
  await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
  await page.keyboard.press('Control+z');
}

async function verifyCutToolPreviewAndEsc(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
): Promise<void> {
  const canvas = page.getByTestId('world-view-canvas');
  await page.getByTestId('bottom-tab-add').click();
  await page.getByTestId('new-sketch-plane-xy').click();
  await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
  await drawOffAxisRectAndEnterPart(page, driver, { dx: 48, dy: 20 }, { dx: 96, dy: -20 });

  await page.getByTestId('rail-part-revolve').click();
  await expect(page.getByTestId('revolve-panel')).toBeVisible();
  await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
  await expect(canvas).toHaveAttribute('data-solid-count', '1');
  await page.getByTestId('revolve-op-cut').click();
  await expect(canvas).toHaveAttribute('data-tool-preview', 'remove', { timeout: 60_000 });
  await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '1', { timeout: 60_000 });
  await expect(canvas).toHaveAttribute('data-solid-count', '1');

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('revolve-panel')).toHaveCount(0);
  await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
  await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '0');
  expect(componentFeatures(await harness.readDocument())).toHaveLength(1);
}

test.describe('Revolve tool journey', () => {
  test('panel v2: live preview tones, OK/Enter applies & selects Select, undo/redo, double-click re-edit, and Esc discards', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(540_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();

      // Draw an off-axis 20x20 rectangle on XY: x in [10, 30], y in [-10, 10] (4 px/mm).
      await drawOffAxisRectAndEnterPart(page, driver, { dx: 40, dy: 40 }, { dx: 120, dy: -40 });
      await page.getByTestId('rail-part-revolve').click();
      await waitForKernel(page);
      await expect(page.getByTestId('revolve-panel')).toBeVisible();
      const canvas = page.getByTestId('world-view-canvas');
      await expect(canvas).toBeVisible();

      // Live see-through preview appears on open and updates on axis/mode/angle edits.
      await page.getByTestId('revolve-axis-y').click();
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
      await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '1', { timeout: 60_000 });
      await expect(canvas).toHaveAttribute('data-solid-count', '0');
      await page.getByTestId('revolve-mode-one-side').click();
      await page.getByTestId('revolve-angle').click();
      await enterNumericValue(page, 'mouse', 180, 'done');
      await expect(page.getByTestId('revolve-apply')).toBeEnabled();
      await page.getByTestId('revolve-apply').click();

      await expect(page.getByTestId('revolve-panel')).toHaveCount(0);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('rail-part-revolve')).toHaveAttribute('aria-pressed', 'false');
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
      await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '0');
      await expect(canvas).toHaveAttribute('data-solid-count', '1', { timeout: 60_000 });

      // Volume = (180/360) * 2 * pi * 20 * 400 = 8000 * pi ~ 25132.74 mm3.
      await expectRevolveVolume(harness, 8000 * Math.PI);
      const features = componentFeatures(await harness.readDocument());
      expect(features).toHaveLength(1);
      const firstId = features[0]?.id ?? '';
      expect(features[0]?.name).toBe('Revolve 1');

      await verifyRevolveUndoRedo(page, harness);
      await verifyRevolveDoubleClickReEdit(page, firstId);
      await verifyCutToolPreviewAndEsc(page, driver, harness);

      // Command Search opens Revolve; Esc closes it with preview cleared.
      await page.keyboard.press('Control+k');
      const searchInput = page.getByTestId('command-search-input');
      await expect(searchInput).toBeVisible();
      await searchInput.fill('Revolve');
      await searchInput.press('Enter');
      await expect(page.getByTestId('revolve-panel')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('revolve-panel')).toHaveCount(0);
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
    } finally {
      await driver.dispose();
    }
  });
});
