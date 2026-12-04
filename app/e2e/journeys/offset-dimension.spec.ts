import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, type HarnessClient } from '../drivers';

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
  const panel = page.getByTestId('extrude-panel');
  await page.getByTestId('extrude-apply').click();
  await expect
    .poll(
      async () =>
        (await panel.count()) === 0 || (await panel.getAttribute('data-applied')) === 'true',
    )
    .toBe(true);
  if ((await panel.count()) > 0) await page.getByTestId('extrude-cancel').click();
  await expect(panel).toHaveCount(0);
}

test.describe('Offset Approach C: dimension to a reference edge', () => {
  test('dimensions a sketch line to a reference edge at 8.00 mm and keeps the reference fixed', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(540_000);

    await page.goto('/');
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.waitForSolverReady();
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
    await expect(page.getByTestId('sketch-reference-chip')).toHaveAttribute(
      'data-status',
      'linked',
    );

    const refLinesSvg = page.locator(
      '[data-testid="sketch-svg"] g[data-reference="true"][data-entity-kind="line"]',
    );
    await expect(refLinesSvg).toHaveCount(4);

    // Draw a rectangle inside the face (a single Line on a face-plane sketch does not commit yet; tracked separately).
    // The face (30 x 20 mm) is centred on the sketch origin at 4 px/mm: its left edge is at dx -60, the rectangle's at dx -48.
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -48, dy: 24 });
    await driver.tap({ dx: -16, dy: -24 });
    await page.getByTestId('tool-popup-apply').click();

    // Activate Dimension tool, pick the sketch line then the left reference edge.
    await page.getByTestId('rail-tool-dimensions.dimension').click();
    await driver.tap({ dx: -48, dy: 8 });
    await driver.tap({ dx: -60, dy: 8 });

    const popup = page.getByTestId('tool-popup');
    await expect(popup).toContainText('Distance');
    await expect(popup).toContainText('From');
    await expect(popup).toContainText(/Line \d/);
    await expect(popup).toContainText('To');
    await expect(popup).toContainText('🔒 Ref · left edge');
    await expect(popup).toContainText('Kind');
    await expect(page.getByTestId('popup-option-dimType-driving')).toBeVisible();
    await expect(page.getByTestId('popup-option-dimType-reference')).toBeVisible();
    await expect(page.getByTestId('popup-input-value')).toBeFocused();

    // Type 8 and press Enter to drive the offset to 8.00 mm.
    await page.keyboard.type('8');
    await page.keyboard.press('Enter');

    const dimLabel = page
      .locator(
        '[data-testid^="dim-label-"]:not([data-testid*="-val-"]):not([data-testid*="-lock-"])',
      )
      .first();
    await expect(dimLabel).toContainText('8.00 mm');

    // Verify document state: dimension saved, reference fixed, sketch line moved to leftRefX + 8.
    const doc = await harness.readDocument();
    const sk = doc.activeSketchId ? doc.nodes[doc.activeSketchId] : null;
    expect(sk?.kind).toBe('sketch');
    if (sk?.kind === 'sketch') {
      const dims = Object.values(sk.dimensions);
      const offsetDim = dims.find((d) => d.kind === 'distance');
      expect(offsetDim).toMatchObject({
        kind: 'distance',
        value: 8,
        locked: true,
        reference: false,
      });

      const refPoints = Object.values(sk.entities).filter(
        (e) => e.kind === 'point' && e.reference === true,
      );
      const minRefX = Math.min(...refPoints.map((p) => (p.kind === 'point' ? p.xMm : Infinity)));
      const dimIds: readonly string[] = offsetDim?.entityIds ?? [];
      const userLine = dimIds
        .map((id) => sk.entities[id])
        .find((e) => e?.kind === 'line' && e.reference !== true);
      expect(userLine?.kind).toBe('line');
      if (userLine?.kind === 'line') {
        const pA = sk.entities[userLine.startPointId];
        const pB = sk.entities[userLine.endPointId];
        expect(pA?.kind === 'point' ? pA.xMm : 0).toBeCloseTo(minRefX + 8, 2);
        expect(pB?.kind === 'point' ? pB.xMm : 0).toBeCloseTo(minRefX + 8, 2);
      }
    }

    const shotPath = testInfo.outputPath('offset-c-01.png');
    await page.screenshot({ path: shotPath });
    await testInfo.attach('offset-c-01.png', { path: shotPath, contentType: 'image/png' });
  });
});
