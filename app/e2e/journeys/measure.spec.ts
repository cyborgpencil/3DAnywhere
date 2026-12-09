import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { projectWorldToScreen } from '@3da/render';
import { gotoApp, createHarnessClient, createInputDriver, type HarnessClient } from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';
import { makeSphereMesh, toBinaryStl } from '../perf/meshFixture';

const KERNEL_WAIT_MS = 480_000;

type Box3 = {
  readonly min: { readonly x: number; readonly y: number; readonly z: number };
  readonly max: { readonly x: number; readonly y: number; readonly z: number };
};

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function extrude60x40x10Box(
  page: Page,
  harness: HarnessClient,
  testInfo: TestInfo,
): Promise<void> {
  await gotoApp(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  const driver = await createInputDriver(page, testInfo);
  try {
    await page.getByTestId('rail-tool-sketch.rect').click();
    // Default zoom is 4 px/mm: 240 x 160 px produces a 60 x 40 mm rectangle.
    await driver.tap({ dx: -120, dy: 80 });
    await driver.tap({ dx: 120, dy: -80 });
    await page.getByTestId('tool-popup-apply').click();

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await waitForKernel(page);
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expect
      .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
        timeout: 60_000,
      })
      .toBe(1);
    await settledCamera(() => harness.readHarnessState());
  } finally {
    await driver.dispose();
  }
}

async function projectSolidPoint(
  page: Page,
  harness: HarnessClient,
  pointPick: (box: Box3) => { readonly x: number; readonly y: number; readonly z: number },
): Promise<{ readonly x: number; readonly y: number }> {
  const snap = await harness.readHarnessState();
  const shape = snap.model?.shapes[0];
  const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
  if (!shape || !canvasBox) throw new Error('missing extruded shape or world-view-canvas');
  const screen = projectWorldToScreen(pointPick(shape.boundingBoxMm), snap.camera, {
    width: canvasBox.width,
    height: canvasBox.height,
  });
  return { x: canvasBox.x + screen.x, y: canvasBox.y + screen.y };
}

test.describe('Part-mode edge length and face area Measure', () => {
  test('desktop: hovers and measures edge length and face area/perimeter, updates on unit switch, and leaves document/undo untouched', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(600_000);
    const harness = createHarnessClient(page);
    await extrude60x40x10Box(page, harness, testInfo);

    await expect(page.getByTestId('rail-measure')).toHaveAttribute('data-tooltip', 'Measure (M)');
    const beforeDoc = JSON.stringify(await harness.readDocument());
    const canUndoBefore = await page.getByTestId('rail-undo').isEnabled();

    await page.keyboard.press('m');
    await expect(page.getByTestId('rail-measure')).toHaveAttribute('aria-pressed', 'true');

    // Hovering an edge lights the amber highlight without waiting for kernel numbers.
    const edgePt = await projectSolidPoint(page, harness, (b) => ({
      x: (b.min.x + b.max.x) / 2,
      y: b.min.y,
      z: b.max.z,
    }));
    await page.mouse.move(edgePt.x, edgePt.y);
    const overlay = page.getByTestId('measure-overlay');
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveAttribute('data-element-kind', 'edge');
    await expect(overlay).toHaveAttribute('data-hover-only', 'true');

    // Clicking measures exact edge length (60.00 mm).
    await page.mouse.click(edgePt.x, edgePt.y);
    const readout = page.getByTestId('measure-readout');
    await expect(readout).toContainText('Edge length 60.00 mm', { timeout: 60_000 });
    await expect(page.getByTestId('measure-label-element')).toContainText('Edge 60.00 mm');
    await page.screenshot({ path: testInfo.outputPath('measure-edge-1280x720.png') });

    // Clicking the top face measures area (2,400.00 mm²) and perimeter (200.00 mm).
    const facePt = await projectSolidPoint(page, harness, (b) => ({
      x: (b.min.x + b.max.x) / 2,
      y: (b.min.y + b.max.y) / 2,
      z: b.max.z,
    }));
    await page.mouse.click(facePt.x, facePt.y);
    await expect(readout).toContainText('Area 2,400.00 mm²', { timeout: 60_000 });
    await expect(readout).toContainText('Perimeter 200.00 mm');
    await expect(page.getByTestId('measure-label-element')).toContainText('Face 2,400.00 mm²');
    await page.screenshot({ path: testInfo.outputPath('measure-face-1280x720.png') });

    // Unit switch to inches updates the live readout without re-measuring.
    await harness.setDisplayUnit('in');
    await expect(readout).toContainText('3.720 in²');
    await expect(readout).toContainText('7.874 in');
    await harness.setDisplayUnit('mm');
    await expect(readout).toContainText('2,400.00 mm²');

    // Esc clears overlay and disarms Measure; no undo entry or document mutation occurred.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('measure-overlay')).toHaveCount(0);
    await expect(page.getByTestId('rail-measure')).toHaveAttribute('aria-pressed', 'false');
    expect(await page.getByTestId('rail-undo').isEnabled()).toBe(canUndoBefore);
    expect(JSON.stringify(await harness.readDocument())).toBe(beforeDoc);
  });

  test('desktop: imported STL mesh keeps point-only Measure with tooltip', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(180_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    const mesh = makeSphereMesh(100, 20);
    await page.getByTestId('file-open-input').setInputFiles({
      name: 'imported-sphere.stl',
      mimeType: 'model/stl',
      buffer: Buffer.from(toBinaryStl(mesh)),
    });
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
      timeout: 30_000,
    });

    await expect(page.getByTestId('rail-measure')).toHaveAttribute(
      'data-tooltip',
      'Edge length and face area need a modelled solid',
    );
    await page.getByTestId('rail-measure').click();
    const box = await page.getByTestId('world-view-canvas').boundingBox();
    if (!box) throw new Error('missing world-view-canvas');
    await page.mouse.click(box.x + box.width / 2 - 40, box.y + box.height / 2);
    await page.mouse.click(box.x + box.width / 2 + 40, box.y + box.height / 2);
    await expect(page.getByTestId('measure-readout')).toContainText('Measure');
    await expect(page.getByTestId('measure-readout')).toContainText('ΔX');
  });

  test('touch: held finger lights edge/face and lift measures it', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(600_000);
    const harness = createHarnessClient(page);
    await extrude60x40x10Box(page, harness, testInfo);

    await page.getByTestId('rail-measure').click();
    await expect(page.getByTestId('rail-measure')).toHaveAttribute('aria-pressed', 'true');

    const cdp = await page.context().newCDPSession(page);
    const edgePt = await projectSolidPoint(page, harness, (b) => ({
      x: (b.min.x + b.max.x) / 2,
      y: b.min.y,
      z: b.max.z,
    }));
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: edgePt.x, y: edgePt.y, id: 1 }],
    });
    await expect(page.getByTestId('measure-overlay')).toHaveAttribute('data-element-kind', 'edge');
    await expect(page.getByTestId('measure-overlay')).toHaveAttribute('data-hover-only', 'true');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByTestId('measure-readout')).toContainText('Edge length 60.00 mm', {
      timeout: 60_000,
    });

    const facePt = await projectSolidPoint(page, harness, (b) => ({
      x: (b.min.x + b.max.x) / 2,
      y: (b.min.y + b.max.y) / 2,
      z: b.max.z,
    }));
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: facePt.x, y: facePt.y, id: 1 }],
    });
    await expect(page.getByTestId('measure-overlay')).toHaveAttribute('data-element-kind', 'face');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByTestId('measure-readout')).toContainText('Area 2,400.00 mm²', {
      timeout: 60_000,
    });
    await expect(page.getByTestId('measure-readout')).toContainText('Perimeter 200.00 mm');
  });

  test('desktop: measures line-to-line angle in Sketch mode (measure-05-angle)', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 120, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 80, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();
      await page.keyboard.press('Escape');

      await page.keyboard.press('m');
      await driver.tap({ dx: 60, dy: 0 });
      await expect(page.getByTestId('measure-readout')).toContainText('Click second line');
      await driver.tap({ dx: 40, dy: -40 });
      await expect(page.getByTestId('measure-readout')).toContainText('Angle 45.0°');
      await expect(page.getByTestId('measure-readout')).toContainText('Supp. 135.0°');
      await expect(page.getByTestId('measure-label-angle')).toContainText('45.0°');

      await page.keyboard.press('Escape');
      await expect(page.getByTestId('measure-overlay')).toHaveCount(0);
    } finally {
      await driver.dispose();
    }
  });
});
