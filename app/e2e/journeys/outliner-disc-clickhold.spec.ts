import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { projectWorldToScreen } from '@3da/render';
import {
  createHarnessClient,
  createInputDriver,
  gotoApp,
  type HarnessClient,
  type InputDriver,
} from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.OUTLINER_DISC_SHOT_DIR ?? '';

async function saveShot(page: Page, filename: string): Promise<void> {
  if (SHOT_DIR.length === 0) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: `${SHOT_DIR}/${filename}` });
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function drawCircleDiscAndExtrude(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('rail-tool-sketch.circle').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap({ dx: -150, dy: 0 });
  await driver.tap({ dx: -120, dy: 0 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.circle').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

async function addSecondRectBody(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('bottom-tab-add').click();
  await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
  await page.getByTestId('new-sketch-plane-xy').click();
  await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);

  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap({ dx: -65, dy: 25 });
  await driver.tap({ dx: -10, dy: -25 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.rect').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await page.getByTestId('extrude-op-new').click();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

async function bodyScreenPoints(
  page: Page,
  harness: HarnessClient,
): Promise<{ readonly x: number; readonly y: number }[]> {
  await settledCamera(() => harness.readHarnessState());
  const snap = await harness.readHarnessState();
  const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
  if (!canvasBox || !snap.model) throw new Error('Missing canvas bounding box or model state');
  return snap.model.shapes.map((shape) => {
    const bb = shape.boundingBoxMm;
    const pt = projectWorldToScreen(
      {
        x: (bb.min.x + bb.max.x) / 2,
        y: (bb.min.y + bb.max.y) / 2,
        z: bb.max.z,
      },
      snap.camera,
      { width: canvasBox.width, height: canvasBox.height },
    );
    return { x: canvasBox.x + pt.x, y: canvasBox.y + pt.y };
  });
}

async function holdBodyAndExpectContext(
  page: Page,
  x: number,
  y: number,
  isTouch: boolean,
): Promise<void> {
  if (!isTouch) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(520);
    await expect(page.getByTestId('canvas-ctx-move')).toBeVisible({ timeout: 5_000 });
    await page.mouse.up();
    return;
  }
  await page.getByTestId('model-select-layer').evaluate(
    (el, pt) => {
      el.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          pointerId: 7,
          pointerType: 'touch',
          button: 0,
          buttons: 1,
          clientX: pt.x,
          clientY: pt.y,
        }),
      );
    },
    { x, y },
  );
  await page.waitForTimeout(520);
  await expect(page.getByTestId('canvas-ctx-move')).toBeVisible({ timeout: 5_000 });
  await page.getByTestId('model-select-layer').evaluate(
    (el, pt) => {
      el.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          cancelable: true,
          pointerId: 7,
          pointerType: 'touch',
          button: 0,
          buttons: 0,
          clientX: pt.x,
          clientY: pt.y,
        }),
      );
    },
    { x, y },
  );
}

async function runJourney(
  page: Page,
  testInfo: Parameters<typeof createInputDriver>[1],
): Promise<void> {
  const isTouch = testInfo.project.name === 'inner-screen-touch';
  await gotoApp(page);
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);

  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  await waitForKernel(page);

  await drawCircleDiscAndExtrude(page, driver);
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
    timeout: 60_000,
  });
  await addSecondRectBody(page, driver);
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
    timeout: 60_000,
  });

  const doc = await harness.readDocument();
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') throw new Error('Expected active component');
  const bodyIds = comp.childIds.filter((id) => doc.nodes[id]?.kind === 'body');
  expect(bodyIds.length).toBeGreaterThanOrEqual(2);
  const discBodyId = bodyIds[0];
  const rectBodyId = bodyIds[1];
  if (!discBodyId || !rectBodyId) throw new Error('Expected both body nodes');

  // Open Outliner and verify both bodies appear under All above Images AND under Bodies.
  await page.getByTestId('rail-pull-right').click();
  await expect(page.getByTestId('outliner-panel')).toBeVisible();
  await expect(page.getByTestId(`outliner-row-${discBodyId}`)).toBeVisible();
  await expect(page.getByTestId(`outliner-row-${rectBodyId}`)).toBeVisible();
  const discAllBox = await page.getByTestId(`outliner-row-${discBodyId}`).boundingBox();
  const imagesBox = await page.getByTestId('outliner-row-__images_folder__').boundingBox();
  if (discAllBox && imagesBox) {
    expect(discAllBox.y).toBeLessThan(imagesBox.y);
  }

  await page.getByTestId('outliner-filter-bodies').click();
  await expect(page.getByTestId(`outliner-row-${discBodyId}`)).toBeVisible();
  await expect(page.getByTestId(`outliner-row-${rectBodyId}`)).toBeVisible();

  // Clicking the disc row in Outliner selects it in viewport.
  await page.getByTestId(`outliner-name-${discBodyId}`).click();
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-selected-count', '1');
  await expect(page.getByTestId(`outliner-row-${discBodyId}`)).toHaveAttribute(
    'data-selected',
    'true',
  );
  await saveShot(
    page,
    isTouch ? 'app-03-outliner-disc-inner.png' : 'app-01-outliner-disc-desktop.png',
  );

  // Close Outliner, switch to Body selection mode, clear selection, and test click-and-hold on disc.
  await page.getByTestId('outliner-close').click();
  await expect(page.getByTestId('outliner-panel')).toHaveCount(0);

  const [discPt] = await bodyScreenPoints(page, harness);
  if (!discPt) throw new Error('Expected projected disc screen point');
  const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
  if (!canvasBox) throw new Error('Expected canvas bounding box');
  const emptyPt = {
    x: Math.round(canvasBox.x + canvasBox.width * 0.25),
    y: Math.round(canvasBox.y + 160),
  };

  await page.getByTestId('select-mode-body').click();
  await expect(page.getByTestId('select-mode-body')).toHaveAttribute('aria-checked', 'true');
  if (isTouch) {
    await page.touchscreen.tap(emptyPt.x, emptyPt.y);
  } else {
    await page.mouse.click(emptyPt.x, emptyPt.y);
  }
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-selected-count', '0');

  await holdBodyAndExpectContext(page, discPt.x, discPt.y, isTouch);
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-selected-count', '1');
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-selected-kind', 'body');
  await saveShot(
    page,
    isTouch ? 'app-04-body-clickhold-inner.png' : 'app-02-body-clickhold-desktop.png',
  );

  // Switching to Auto intentionally clears selection, so re-select the whole body via Outliner
  // and verify click-and-hold in Auto mode still preserves the whole body.
  await page.keyboard.press('Escape');
  await page.getByTestId('select-mode-auto').click();
  await page.getByTestId('rail-pull-right').click();
  await page.getByTestId(`outliner-name-${discBodyId}`).click();
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-selected-kind', 'body');
  await page.getByTestId('outliner-close').click();
  await holdBodyAndExpectContext(page, discPt.x, discPt.y, isTouch);
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-selected-kind', 'body');
}

test.describe('Outliner body reconciliation and Body click-hold', () => {
  test('desktop: disc body appears in Outliner All/Bodies and Body click-hold never falls through to face/edge', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(600_000);
    await runJourney(page, testInfo);
  });

  test('inner-screen: disc body appears in Outliner All/Bodies and touch click-hold preserves Body mode', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen-touch journey.');
    test.setTimeout(600_000);
    await runJourney(page, testInfo);
  });
});
