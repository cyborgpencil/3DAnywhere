import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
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
const SHOT_DIR = process.env.OUTLINER_SEL_SHOT_DIR ?? '';

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

function bodyNodeIds(doc: ProjectDocument): readonly string[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  return comp.childIds.filter((id) => doc.nodes[id]?.kind === 'body');
}

async function drawAndExtrudeRect(
  page: Page,
  driver: InputDriver,
  p1: { readonly dx: number; readonly dy: number },
  p2: { readonly dx: number; readonly dy: number },
  createNewBody: boolean,
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap(p1);
  await driver.tap(p2);
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.rect').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  if (createNewBody) {
    await page.getByTestId('extrude-op-new').click();
  }
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

async function addSecondSketch(page: Page): Promise<void> {
  await page.getByTestId('bottom-tab-add').click();
  await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
  await page.getByTestId('new-sketch-plane-xy').click();
  await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
}

async function shapeScreenPoints(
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

test.describe('Outliner viewport selection sync', () => {
  test('desktop: viewport select, multi-select, clear, two-way click, and scroll-into-view', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(600_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    // Create two separated bodies in the left/center viewport so neither sits behind the Outliner.
    await drawAndExtrudeRect(page, driver, { dx: -240, dy: 40 }, { dx: -140, dy: -40 }, false);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
      timeout: 60_000,
    });
    await addSecondSketch(page);
    await drawAndExtrudeRect(page, driver, { dx: -80, dy: 40 }, { dx: 20, dy: -40 }, true);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
      timeout: 60_000,
    });

    const [body1Id, body2Id] = bodyNodeIds(await harness.readDocument());
    expect(body1Id).toBeTruthy();
    expect(body2Id).toBeTruthy();
    if (!body1Id || !body2Id) throw new Error('Expected two body nodes');

    // Open Outliner and verify it stays open while picking in the viewport.
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();

    const [p1, p2] = await shapeScreenPoints(page, harness);
    if (!p1 || !p2) throw new Error('Expected two shape screen points');

    // 1. Single-click Body 1 in viewport -> Outliner marks Body 1 and shows 1 selected.
    await page.mouse.click(p1.x, p1.y);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-selected-count', '1');
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    await expect(page.getByTestId(`outliner-row-${body1Id}`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    await expect(page.getByTestId(`outliner-row-${body1Id}`)).toHaveAttribute(
      'data-viewport-selected',
      'true',
    );
    await expect(page.getByTestId(`outliner-row-${body2Id}`)).toHaveAttribute(
      'data-selected',
      'false',
    );
    await expect(page.getByTestId('outliner-selection-count')).toHaveText('1 selected');
    if (SHOT_DIR.length > 0) {
      await page.screenshot({ path: `${SHOT_DIR}/app-01-single-select-desktop.png` });
    }

    // 2. Shift+click Body 2 in viewport -> Outliner marks BOTH Body 1 and Body 2 (2 selected).
    await page.keyboard.down('Shift');
    await page.mouse.click(p2.x, p2.y);
    await page.keyboard.up('Shift');
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-selected-count', '2');
    await expect(page.getByTestId(`outliner-row-${body1Id}`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    await expect(page.getByTestId(`outliner-row-${body2Id}`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    await expect(page.getByTestId('outliner-selection-count')).toHaveText('2 selected');
    if (SHOT_DIR.length > 0) {
      await page.screenshot({ path: `${SHOT_DIR}/app-02-multi-select-desktop.png` });
    }

    // 3. Click empty viewport space -> clears both viewport and Outliner selection.
    await page.mouse.click(160, 140);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-selected-count', '0');
    await expect(page.getByTestId(`outliner-row-${body1Id}`)).toHaveAttribute(
      'data-selected',
      'false',
    );
    await expect(page.getByTestId(`outliner-row-${body2Id}`)).toHaveAttribute(
      'data-selected',
      'false',
    );
    await expect(page.getByTestId('outliner-selection-count')).toHaveCount(0);

    // 4. Two-way sync: clicking Body 2 in Outliner selects Body 2 in the viewport.
    await page.getByTestId(`outliner-name-${body2Id}`).click();
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-selected-count', '1');
    await expect(page.getByTestId(`outliner-row-${body2Id}`)).toHaveAttribute(
      'data-selected',
      'true',
    );

    // 5. Off-screen scroll-into-view: add enough folders to overflow `.outliner-list`,
    //    scroll `.outliner-list` to the bottom so Body 1 is above the scroll viewport,
    //    then click Body 1 in the 3D viewport and verify its row scrolls back into view.
    await page.mouse.click(160, 140);
    for (let i = 0; i < 16; i += 1) {
      await page.getByTestId('outliner-add-folder').click();
    }
    const list = page.getByTestId('outliner-list');
    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const listBox = await list.boundingBox();
    const row1Before = await page.getByTestId(`outliner-row-${body1Id}`).boundingBox();
    if (!listBox || !row1Before) throw new Error('Missing list or row1 bounding box');
    expect(row1Before.y).toBeLessThan(listBox.y);

    await page.mouse.click(p1.x, p1.y);
    await expect(page.getByTestId(`outliner-row-${body1Id}`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    const row1After = await page.getByTestId(`outliner-row-${body1Id}`).boundingBox();
    if (!row1After) throw new Error('Missing row1After bounding box');
    expect(row1After.y).toBeGreaterThanOrEqual(listBox.y - 1);
    expect(row1After.y + row1After.height).toBeLessThanOrEqual(listBox.y + listBox.height + 1);
  });

  test('inner-screen: tap body in viewport -> Outliner marks row in right half with unclipped controls', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(600_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await drawAndExtrudeRect(page, driver, { dx: -160, dy: 40 }, { dx: -60, dy: -40 }, false);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
      timeout: 60_000,
    });
    const [body1Id] = bodyNodeIds(await harness.readDocument());
    if (!body1Id) throw new Error('Expected body node');

    const [p1] = await shapeScreenPoints(page, harness);
    if (!p1) throw new Error('Expected shape screen point');
    await page.touchscreen.tap(p1.x, p1.y);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-selected-count', '1');

    await page.getByTestId('rail-pull-right').click();
    const panel = page.getByTestId('outliner-panel');
    await expect(panel).toBeVisible();
    await expect(page.getByTestId(`outliner-row-${body1Id}`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    await expect(page.getByTestId(`outliner-row-${body1Id}`)).toHaveAttribute(
      'data-viewport-selected',
      'true',
    );
    await expect(page.getByTestId('outliner-selection-count')).toHaveText('1 selected');

    const panelBox = await panel.boundingBox();
    const moreBox = await page.getByTestId(`outliner-more-${body1Id}`).boundingBox();
    if (!panelBox || !moreBox) throw new Error('Missing panel or more button bounding box');
    expect(panelBox.x).toBeGreaterThanOrEqual(380);
    expect(moreBox.x + moreBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width + 1);

    if (SHOT_DIR.length > 0) {
      await page.screenshot({ path: `${SHOT_DIR}/app-03-inner-screen-select.png` });
    }
  });
});
