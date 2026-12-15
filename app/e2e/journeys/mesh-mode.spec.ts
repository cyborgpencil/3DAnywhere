import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp, type HarnessClient } from '../drivers';
import {
  drawCenteredRect,
  resetSketchScene,
  switchToPartAndWaitKernel,
} from '../frame-check/scenarios/scenarioHelpers.ts';

async function addMeshPrimitive(
  page: Page,
  kind: 'cube' | 'sphere',
  sizeMm: string,
): Promise<void> {
  await page.getByTestId('rail-mesh-add').click();
  await expect(page.getByTestId('mesh-add-panel')).toBeVisible();
  await page.getByTestId(`mesh-add-${kind}`).click();
  await page.getByTestId('mesh-add-size').fill(sizeMm);
  await page.getByTestId('mesh-add-ok').click();
  await expect(page.getByTestId('mesh-add-panel')).toHaveCount(0);
}

async function selectMeshTopFaces(page: Page): Promise<void> {
  await page.getByTestId('select-mode-face').click();
  await expect(page.getByTestId('select-mode-face')).toHaveAttribute('aria-checked', 'true');
  const box = await page.getByTestId('world-view-canvas').boundingBox();
  if (box) {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  const extrudeBtn = page.getByTestId('rail-mesh-extrude');
  if (!(await extrudeBtn.isEnabled())) {
    await page.keyboard.press('Control+a');
  }
  await expect(extrudeBtn).toBeEnabled();
}

async function exerciseEditToolsAndBoolean(page: Page): Promise<void> {
  await page.getByTestId('select-mode-face').click();
  await expect(page.getByTestId('select-mode-face')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('select-mode-body')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('select-mode-face')).toHaveAttribute('aria-checked', 'true');

  await selectMeshTopFaces(page);
  await page.getByTestId('select-mode-vertex').click();
  await expect(page.getByTestId('select-mode-vertex')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('select-mode-edge').click();
  await expect(page.getByTestId('select-mode-edge')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('select-mode-face').click();
  await expect(page.getByTestId('select-mode-face')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('rail-mesh-extrude')).toBeEnabled();

  await page.getByTestId('rail-mesh-extrude').click();
  await expect(page.getByTestId('mesh-extrude-panel')).toBeVisible();
  await page.getByTestId('mesh-extrude-distance').fill('10');
  await page.getByTestId('mesh-extrude-ok').click();
  await expect(page.getByTestId('mesh-extrude-panel')).toHaveCount(0);

  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+y');

  await page.getByTestId('rail-mesh-subdivide').click();
  await expect(page.getByTestId('mesh-subdivide-panel')).toBeVisible();
  await page.getByTestId('mesh-subdivide-ok').click();
  await expect(page.getByTestId('mesh-subdivide-panel')).toHaveCount(0);

  await page.getByTestId('rail-mesh-merge').click();
  await expect(page.getByTestId('mesh-merge-panel')).toBeVisible();
  await page.getByTestId('mesh-merge-mode-distance').click();
  await page.getByTestId('mesh-merge-ok').click();
  await expect(page.getByTestId('mesh-merge-panel')).toHaveCount(0);

  await addMeshPrimitive(page, 'sphere', '20');
  await expect(page.getByTestId('rail-mesh-boolean')).toBeEnabled();
  await page.getByTestId('rail-mesh-boolean').click();
  await expect(page.getByTestId('mesh-boolean-panel')).toBeVisible();
  await page.getByTestId('mesh-boolean-op-subtract').click();
  await page.getByTestId('mesh-boolean-apply').click();
  await expect(page.getByTestId('mesh-boolean-panel')).toHaveCount(0, { timeout: 30_000 });
}

async function ensureFilesMenuOpen(page: Page): Promise<void> {
  if (!(await page.getByTestId('files-menu').isVisible())) {
    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-menu')).toBeVisible();
  }
}

async function verifyMeshExportsAndRoundTrip(
  page: Page,
  harness: HarnessClient,
  archivePath: string,
): Promise<void> {
  const stlDlPromise = page.waitForEvent('download', { timeout: 30_000 });
  await ensureFilesMenuOpen(page);
  await page.getByTestId('files-export-stl').click();
  const stlDownload = await stlDlPromise;
  expect(stlDownload.suggestedFilename()).toMatch(/\.stl$/i);

  const mfDlPromise = page.waitForEvent('download', { timeout: 30_000 });
  await ensureFilesMenuOpen(page);
  await page.getByTestId('files-export-3mf').click();
  const mfDownload = await mfDlPromise;
  expect(mfDownload.suggestedFilename()).toMatch(/\.3mf$/i);

  await ensureFilesMenuOpen(page);
  await page.getByTestId('files-export-step').click();
  await expect(page.getByTestId('toast-bar')).toContainText(/step/i);
  await expect(page.getByTestId('a11y-live-alert')).toContainText(/step/i);

  if (await page.getByTestId('files-menu').isVisible()) {
    await page.keyboard.press('Escape');
  }
  const archiveDlPromise = page.waitForEvent('download', { timeout: 30_000 });
  await page.keyboard.press('Control+s');
  const archiveDl = await archiveDlPromise;
  await archiveDl.saveAs(archivePath);

  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await page.getByTestId('file-open-input').setInputFiles(archivePath);
  await page.keyboard.press('Alt+3');
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'mesh');
  await expect(page.getByTestId('mesh-empty-card')).toHaveCount(0, { timeout: 20_000 });
}

test.describe('Mesh Mode end-to-end journeys', () => {
  test('converts solid, adds primitives, edits elements, runs manifold Boolean, exports STL/3MF, refuses STEP, and round-trips .3da on desktop-mouse', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop Mesh Mode full journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await resetSketchScene(harness);
    expect(await page.evaluate(() => self.crossOriginIsolated)).toBe(true);

    // Build a solid box first, switch to Mesh Mode -> empty card shows dimmed/locked convert button.
    await drawCenteredRect(page, driver);
    await switchToPartAndWaitKernel(page, harness);
    await page.getByTestId('rail-part-extrude').click();
    await page.getByTestId('extrude-apply').click();
    await expect
      .poll(async () => ((await harness.readHarnessState()).model?.shapes.length ?? 0) > 0, {
        timeout: 60_000,
      })
      .toBe(true);

    await page.keyboard.press('Alt+3');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'mesh');
    await expect(page.getByTestId('mesh-empty-card')).toBeVisible();
    await page.getByTestId('mesh-empty-convert').click();
    await expect(page.getByTestId('mesh-empty-card')).toHaveCount(0);

    // Switch to Body mode via Tab and delete converted mesh -> returns to empty card; then reset into a clean mesh-only scene.
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('select-mode-body')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('rail-mesh-delete').click();
    await expect(page.getByTestId('mesh-empty-card')).toBeVisible();
    await resetSketchScene(harness);
    await page.keyboard.press('Alt+3');
    await expect(page.getByTestId('mesh-empty-card')).toBeVisible();
    await page.getByTestId('mesh-empty-add').click();
    await expect(page.getByTestId('mesh-add-panel')).toBeVisible();
    await page.getByTestId('mesh-add-cube').click();
    await page.getByTestId('mesh-add-subdivisions').fill('1');
    await page.getByTestId('mesh-add-ok').click();
    await expect(page.getByTestId('mesh-add-panel')).toHaveCount(0);

    await exerciseEditToolsAndBoolean(page);
    await verifyMeshExportsAndRoundTrip(page, harness, testInfo.outputPath('mesh-roundtrip.3da'));
    expect(errors).toEqual([]);
  });

  test('keeps Mesh panels out of the 376 px crease with >= 44 px touch targets on inner-screen-touch', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch layout check.');
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await resetSketchScene(harness);
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-mesh').click();
    await expect(page.getByTestId('mesh-empty-card')).toBeVisible();

    await page.getByTestId('mesh-empty-add').click();
    const panel = page.getByTestId('mesh-add-panel');
    await expect(panel).toBeVisible();
    const panelBox = await panel.boundingBox();
    expect(panelBox).not.toBeNull();
    expect(panelBox?.x ?? 0).toBeGreaterThanOrEqual(376);

    const okBox = await page.getByTestId('mesh-add-ok').boundingBox();
    expect(okBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(errors).toEqual([]);
  });
});
