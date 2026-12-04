import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { projectWorldToScreen } from '@3da/render';
import { createHarnessClient, createInputDriver, type HarnessClient } from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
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

async function extrudeInitialBox(
  page: Page,
  harness: HarnessClient,
  testInfo: TestInfo,
): Promise<void> {
  const driver = await createInputDriver(page, testInfo);
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -60, dy: 40 });
  await driver.tap({ dx: 60, dy: -40 });
  await page.getByTestId('tool-popup-apply').click();

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await waitForKernel(page);
  await expect(page.getByTestId('extrude-apply')).toBeEnabled();
  await applyExtrudeAndClose(page);
  await expect
    .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
      timeout: 60_000,
    })
    .toBe(1);
}

async function clickProjectedSolidEdge(
  page: Page,
  harness: HarnessClient,
  pointPick: (box: {
    readonly min: { readonly x: number; readonly y: number; readonly z: number };
    readonly max: { readonly x: number; readonly y: number; readonly z: number };
  }) => { readonly x: number; readonly y: number; readonly z: number },
): Promise<void> {
  const snap = await harness.readHarnessState();
  const shape = snap.model?.shapes[0];
  const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
  if (!shape || !canvasBox) throw new Error('missing extruded shape or world-view-canvas');
  const worldPt = pointPick(shape.boundingBoxMm);
  const screen = projectWorldToScreen(worldPt, snap.camera, {
    width: canvasBox.width,
    height: canvasBox.height,
  });
  await page.mouse.click(canvasBox.x + screen.x, canvasBox.y + screen.y);
}

test.describe('Fillet and Chamfer desktop journey', () => {
  test('extrude box, apply R=2 Fillet via Shift+F, undo/redo, and apply Equal Chamfer', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(540_000);

    await page.goto('/');
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    await extrudeInitialBox(page, harness, testInfo);
    const baseVolume = (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0;

    await expect(page.getByTestId('rail-part-fillet')).toBeEnabled();
    await expect(page.getByTestId('rail-part-chamfer')).toBeEnabled();
    await page.getByTestId('view-cube-fit').click();
    await settledCamera(() => harness.readHarnessState());

    await page.keyboard.press('Shift+F');
    await expect(page.getByTestId('fillet-panel')).toBeVisible();
    await expect(page.getByTestId('fillet-apply')).toBeDisabled();

    await clickProjectedSolidEdge(page, harness, (b) => ({
      x: b.max.x,
      y: (b.min.y + b.max.y) / 2,
      z: b.max.z,
    }));
    await expect(page.getByTestId('fillet-apply')).toBeEnabled();

    await page.getByTestId('fillet-radius').click();
    await page.keyboard.press('Backspace');
    await page.keyboard.type('2');
    await page.keyboard.press('Tab'); // single Enter applies the dialog on desktop
    await expect(page.getByTestId('fillet-apply')).toBeEnabled();
    await page.getByTestId('fillet-apply').click();
    await expect(page.getByTestId('fillet-panel')).toHaveCount(0);
    await page.getByTestId('rail-features').click();

    await expect(page.getByTestId('timeline-strip')).toContainText('Fillet 1');
    await expect
      .poll(async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0, {
        timeout: 60_000,
      })
      .toBeLessThan(baseVolume);

    await page.keyboard.press('Control+z');
    await expect(page.getByTestId('timeline-strip')).not.toContainText('Fillet 1');
    await page.keyboard.press('Control+y');
    await expect(page.getByTestId('timeline-strip')).toContainText('Fillet 1');

    await page.keyboard.press('Shift+C');
    await expect(page.getByTestId('fillet-panel')).toBeVisible();
    await clickProjectedSolidEdge(page, harness, (b) => ({
      x: b.min.x,
      y: (b.min.y + b.max.y) / 2,
      z: b.max.z,
    }));
    await page.getByTestId('fillet-apply').click();
    await expect(page.getByTestId('fillet-panel')).toHaveCount(0);
    await page.getByTestId('rail-features').click();
    await expect(page.getByTestId('timeline-strip')).toContainText('Chamfer 1');
  });
});
