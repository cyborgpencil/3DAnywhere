import { expect, test, type Page } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver, type HarnessClient } from '../drivers';
import { runOffset03Scenario, runOffset04Scenario } from '../frame-check/scenarios/offset.ts';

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

test.describe('Offset Approach A: face outline as locked reference', () => {
  test('copies face outline as locked references, refuses delete, and extrudes only inner circle', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(540_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    // Draw a base 30 x 20 rectangle in Sketch 1.
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -60, dy: 40 });
    await driver.tap({ dx: 60, dy: -40 });
    await page.getByTestId('tool-popup-apply').click();

    // Open Part mode via the Mode drop-down and extrude it 10 mm.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await waitForKernel(page);
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    await applyExtrudeAndClose(page);
    await expectTopZ(harness, 9.5);
    await expect(page.getByTestId('world-view-canvas')).toBeVisible();

    // Pick the top planar face and press S to create Sketch 2 on the face.
    const faceFilter = page.getByTestId('select-filter-face');
    if (await faceFilter.isVisible()) await faceFilter.click();
    const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
    if (!canvasBox) throw new Error('world-view-canvas missing boundingBox');
    const cx = canvasBox.x + canvasBox.width / 2;
    const cy = canvasBox.y + canvasBox.height / 2 - 25;
    await page.mouse.click(cx, cy);
    await page.mouse.click(cx, cy, { button: 'right' });
    await expect(page.getByTestId('canvas-ctx-sketch-on-face')).toBeEnabled();
    await page.keyboard.press('Escape');
    await page.keyboard.press('s');

    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
    const chip = page.getByTestId('sketch-reference-chip');
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAttribute('data-status', 'linked');
    await expect(chip).toContainText('Reference · Extrude 1 · top face · linked');

    const refLinesSvg = page.locator(
      '[data-testid="sketch-svg"] g[data-reference="true"][data-entity-kind="line"]',
    );
    const refPointsSvg = page.locator(
      '[data-testid="sketch-svg"] g[data-reference="true"][data-entity-kind="point"]',
    );
    await expect(refLinesSvg).toHaveCount(4);
    await expect(refPointsSvg).toHaveCount(4);

    // Verify 4 reference lines and 4 reference points in the document model.
    const docAfterS = await harness.readDocument();
    const activeSketch = docAfterS.activeSketchId
      ? docAfterS.nodes[docAfterS.activeSketchId]
      : null;
    expect(activeSketch?.kind).toBe('sketch');
    if (activeSketch?.kind === 'sketch') {
      const refEnts = Object.values(activeSketch.entities).filter((e) => e.reference === true);
      expect(refEnts.filter((e) => e.kind === 'line')).toHaveLength(4);
      expect(refEnts.filter((e) => e.kind === 'point')).toHaveLength(4);
    }

    // Try to select and delete one reference line — must be refused.
    const firstLineEl = refLinesSvg.first().locator('line').first();
    const x1 = Number(await firstLineEl.getAttribute('x1'));
    const y1 = Number(await firstLineEl.getAttribute('y1'));
    const x2 = Number(await firstLineEl.getAttribute('x2'));
    const y2 = Number(await firstLineEl.getAttribute('y2'));
    const svgBox = await page.getByTestId('sketch-svg').boundingBox();
    if (!svgBox) throw new Error('sketch-svg missing boundingBox');
    await page.mouse.click(svgBox.x + (x1 + x2) / 2, svgBox.y + (y1 + y2) / 2);
    await page.keyboard.press('Delete');

    await expect(refLinesSvg).toHaveCount(4);
    const docAfterDelete = await harness.readDocument();
    const sketchAfterDelete = docAfterDelete.activeSketchId
      ? docAfterDelete.nodes[docAfterDelete.activeSketchId]
      : null;
    expect(sketchAfterDelete?.kind).toBe('sketch');
    if (sketchAfterDelete?.kind === 'sketch') {
      expect(
        Object.values(sketchAfterDelete.entities).filter(
          (e) => e.kind === 'line' && e.reference === true,
        ),
      ).toHaveLength(4);
    }

    // Draw a 10 mm diameter circle inside the reference outline (center at origin, radius 5 mm = 20 px).
    await page.getByTestId('rail-tool-sketch.circle').click();
    await driver.tap({ dx: 0, dy: 0 });
    await driver.tap({ dx: 20, dy: 0 });
    await page.getByTestId('tool-popup-apply').click();

    // Save 1280x720 desktop screenshot showing the sketch on face with locked references and inner circle.
    const shotPath = testInfo.outputPath('offset-a-01.png');
    await page.screenshot({ path: shotPath });
    await testInfo.attach('offset-a-01.png', { path: shotPath, contentType: 'image/png' });

    // Switch back to Part mode via the Mode drop-down and extrude the circle 10 mm.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    // Face-bound sketches default to Join since B3; pick New to verify only the inner circle extrudes.
    await page.getByTestId('extrude-op-new').click();
    await applyExtrudeAndClose(page);
    await expectTopZ(harness, 19.5);

    // Confirm only the circle (volume ~785 mm3, bbox ~10x10 mm) was extruded, not the 30x20 reference outline.
    const finalShapes = (await harness.readHarnessState()).model?.shapes ?? [];
    const upperSolid = finalShapes.find((s) => s.boundingBoxMm.max.z >= 19.5);
    expect(upperSolid).toBeDefined();
    if (upperSolid) {
      expect(upperSolid.volumeMm3).toBeGreaterThan(700);
      expect(upperSolid.volumeMm3).toBeLessThan(1200);
      const widthX = upperSolid.boundingBoxMm.max.x - upperSolid.boundingBoxMm.min.x;
      const widthY = upperSolid.boundingBoxMm.max.y - upperSolid.boundingBoxMm.min.y;
      expect(widthX).toBeLessThan(15);
      expect(widthY).toBeLessThan(15);
    }
  });

  test('follows an upstream Extrude rebuild while keeping 8.00 mm offset and updated chip (offset-03)', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(540_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await runOffset03Scenario({ page, harness, driver });
      const shotPath = testInfo.outputPath('offset-03-linked-after-change.png');
      await page.screenshot({ path: shotPath });
      await testInfo.attach('offset-03-linked-after-change.png', {
        path: shotPath,
        contentType: 'image/png',
      });
    } finally {
      await driver.dispose();
    }
  });

  test('turns references amber and shows Fixed copy warning when host feature is suppressed (offset-04)', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(540_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await runOffset04Scenario({ page, harness, driver });
      const shotPath = testInfo.outputPath('offset-04-fixed-copy-warning.png');
      await page.screenshot({ path: shotPath });
      await testInfo.attach('offset-04-fixed-copy-warning.png', {
        path: shotPath,
        contentType: 'image/png',
      });
    } finally {
      await driver.dispose();
    }
  });
});
