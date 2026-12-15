import { mkdirSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import { projectWorldToScreen } from '@3da/render';

type DecodedRgbaImage = {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
};

function decodePngRgba(bytes: Uint8Array): DecodedRgbaImage {
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 6;
  const idatChunks: Uint8Array[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  while (offset + 8 <= bytes.length) {
    const len = view.getUint32(offset);
    const kind = String.fromCharCode(
      bytes[offset + 4] ?? 0,
      bytes[offset + 5] ?? 0,
      bytes[offset + 6] ?? 0,
      bytes[offset + 7] ?? 0,
    );
    const data = bytes.subarray(offset + 8, offset + 8 + len);
    if (kind === 'IHDR') {
      const ihdr = new DataView(data.buffer, data.byteOffset, data.byteLength);
      width = ihdr.getUint32(0);
      height = ihdr.getUint32(4);
      colorType = data[9] ?? 6;
    } else if (kind === 'IDAT') {
      idatChunks.push(data);
    } else if (kind === 'IEND') {
      break;
    }
    offset += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idatChunks));
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)] ?? 0;
    const rowStart = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x += 1) {
      const rawByte = raw[rowStart + x] ?? 0;
      const a =
        x >= bpp
          ? (rgba[y * width * 4 + Math.floor((x - bpp) / bpp) * 4 + ((x - bpp) % bpp)] ?? 0)
          : 0;
      const b = y > 0 ? (rgba[(y - 1) * width * 4 + Math.floor(x / bpp) * 4 + (x % bpp)] ?? 0) : 0;
      const c =
        x >= bpp && y > 0
          ? (rgba[(y - 1) * width * 4 + Math.floor((x - bpp) / bpp) * 4 + ((x - bpp) % bpp)] ?? 0)
          : 0;
      let val = rawByte;
      if (filter === 1) val = (rawByte + a) & 0xff;
      else if (filter === 2) val = (rawByte + b) & 0xff;
      else if (filter === 3) val = (rawByte + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        val = (rawByte + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      }
      const px = Math.floor(x / bpp);
      const ch = x % bpp;
      rgba[(y * width + px) * 4 + ch] = val;
      if (bpp === 3) rgba[(y * width + px) * 4 + 3] = 255;
    }
  }
  return { width, height, rgba };
}

function countOrangeDeltaPixelsInRect(
  selectedImg: DecodedRgbaImage,
  baselineImg: DecodedRgbaImage,
  rect: {
    readonly minX: number;
    readonly minY: number;
    readonly maxX: number;
    readonly maxY: number;
  },
): number {
  const x0 = Math.max(0, Math.floor(rect.minX));
  const y0 = Math.max(0, Math.floor(rect.minY));
  const x1 = Math.min(selectedImg.width, Math.ceil(rect.maxX));
  const y1 = Math.min(selectedImg.height, Math.ceil(rect.maxY));
  let count = 0;
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = (y * selectedImg.width + x) * 4;
      const r = selectedImg.rgba[i] ?? 0;
      const g = selectedImg.rgba[i + 1] ?? 0;
      const b = selectedImg.rgba[i + 2] ?? 0;
      const isOrange = r >= 175 && g >= 90 && g <= 190 && b <= 90 && r > b + 35;
      if (!isOrange) continue;
      if (r - (baselineImg.rgba[i] ?? 0) > 20) {
        count += 1;
      }
    }
  }
  return count;
}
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

    const canvas = page.getByTestId('world-view-canvas');
    await expect(canvas).toHaveAttribute('data-outline-width-px', '3');

    // Open Outliner and verify it stays open while picking in the viewport.
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();

    const [p1, p2] = await shapeScreenPoints(page, harness);
    if (!p1 || !p2) throw new Error('Expected two shape screen points');

    // 1. Single-click Body 1 in viewport -> Outliner marks Body 1, 3 px screen-space silhouette renders orange pixels around Body 1 (clear of UI chrome).
    const canvasBoxDesktop = await canvas.boundingBox();
    if (!canvasBoxDesktop) throw new Error('Missing canvas box');
    const beforeSelectShot = decodePngRgba(await canvas.screenshot());
    await page.mouse.click(p1.x, p1.y);
    await expect(canvas).toHaveAttribute('data-selected-count', '1');
    await expect(canvas).toHaveAttribute('data-selected-outline-count', '1');
    const firstActiveId = await canvas.getAttribute('data-active-outline-id');
    expect(firstActiveId).toBeTruthy();
    const singleShot = decodePngRgba(await canvas.screenshot());
    const scaleXDesktop = singleShot.width / Math.max(1, canvasBoxDesktop.width);
    const scaleYDesktop = singleShot.height / Math.max(1, canvasBoxDesktop.height);
    const orangePx = countOrangeDeltaPixelsInRect(singleShot, beforeSelectShot, {
      minX: Math.max(95, p1.x - canvasBoxDesktop.x - 160) * scaleXDesktop,
      maxX: Math.min(815, p1.x - canvasBoxDesktop.x + 160) * scaleXDesktop,
      minY: Math.max(95, p1.y - canvasBoxDesktop.y - 160) * scaleYDesktop,
      maxY: Math.min(620, p1.y - canvasBoxDesktop.y + 160) * scaleYDesktop,
    });
    expect(orangePx).toBeGreaterThan(80);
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

    // 2. Shift+click Body 2 in viewport -> BOTH Body 1 & Body 2 outlined, active outline moves to Body 2.
    await page.keyboard.down('Shift');
    await page.mouse.click(p2.x, p2.y);
    await page.keyboard.up('Shift');
    await expect(canvas).toHaveAttribute('data-selected-count', '2');
    await expect(canvas).toHaveAttribute('data-selected-outline-count', '2');
    const secondActiveId = await canvas.getAttribute('data-active-outline-id');
    expect(secondActiveId).toBeTruthy();
    expect(secondActiveId).not.toBe(firstActiveId);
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

    const innerCanvas = page.getByTestId('world-view-canvas');
    await expect(innerCanvas).toHaveAttribute('data-outline-width-px', '4');

    const [p1] = await shapeScreenPoints(page, harness);
    if (!p1) throw new Error('Expected shape screen point');
    const canvasBoxInner = await innerCanvas.boundingBox();
    if (!canvasBoxInner) throw new Error('Missing inner canvas box');
    const innerBeforeShot = decodePngRgba(await innerCanvas.screenshot());
    await page.touchscreen.tap(p1.x, p1.y);
    await expect(innerCanvas).toHaveAttribute('data-selected-count', '1');
    await expect(innerCanvas).toHaveAttribute('data-selected-outline-count', '1');
    const innerShot = decodePngRgba(await innerCanvas.screenshot());
    const scaleXInner = innerShot.width / Math.max(1, canvasBoxInner.width);
    const scaleYInner = innerShot.height / Math.max(1, canvasBoxInner.height);
    const innerOrangePx = countOrangeDeltaPixelsInRect(innerShot, innerBeforeShot, {
      minX: Math.max(85, p1.x - canvasBoxInner.x - 160) * scaleXInner,
      maxX: Math.min(canvasBoxInner.width - 85, p1.x - canvasBoxInner.x + 160) * scaleXInner,
      minY: Math.max(90, p1.y - canvasBoxInner.y - 160) * scaleYInner,
      maxY: Math.min(canvasBoxInner.height - 95, p1.y - canvasBoxInner.y + 160) * scaleYInner,
    });
    expect(innerOrangePx).toBeGreaterThan(80);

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
      await saveShot(page, 'app-03-inner-screen-select.png');
    }
  });

  test('desktop: parametric enclosure defaults collapsed, shows left chevron, and highlights active selection from viewport and outliner', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(600_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);

    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    // Generate a Parametric Enclosure in Part mode.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await page.getByTestId('param-addon-def-parametric-enclosure').click();
    await page.getByTestId('param-addon-configure').click();
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);

    await expect
      .poll(
        async () => {
          const model = (await harness.readHarnessState()).model;
          return model?.status === 'ok' && model.shapes.length >= 5 ? model.shapes.length : 0;
        },
        { timeout: 120_000 },
      )
      .toBeGreaterThanOrEqual(5);

    await page.getByTestId('view-cube-fit').click();
    await page.waitForTimeout(250);

    const doc = await harness.readDocument();
    const inst = doc.parametricObjects?.[0];
    expect(inst).toBeTruthy();
    if (!inst) throw new Error('Expected Parametric Enclosure instance');
    const groupId = `param:${inst.id}`;

    // Open Outliner: parametric combo defaults to collapsed and chevron sits left of the name.
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();

    const groupRow = page.getByTestId(`outliner-row-${groupId}`);
    await expect(groupRow).toBeVisible();
    await expect(groupRow).toHaveAttribute('data-collapsible', 'true');
    await expect(groupRow).toHaveAttribute('data-collapsed', 'true');

    const visBox = await page.getByTestId(`outliner-vis-${groupId}`).boundingBox();
    const caretBox = await page.getByTestId(`outliner-toggle-${groupId}`).boundingBox();
    const nameBox = await page.getByTestId(`outliner-name-${groupId}`).boundingBox();
    if (!visBox || !caretBox || !nameBox) throw new Error('Missing parametric row boxes');
    expect(visBox.x).toBeLessThan(caretBox.x);
    expect(caretBox.x + caretBox.width).toBeLessThanOrEqual(nameBox.x + 8);

    // Child rows are hidden while collapsed.
    await expect(page.locator(`[data-testid^="outliner-row-param-body:${inst.id}:"]`)).toHaveCount(
      0,
    );

    // Click a panel in the 3D viewport -> collapsed parametric parent highlights active-selected.
    const pts = await shapeScreenPoints(page, harness);
    const pickPt = pts.find((pt) => pt.x > 100 && pt.x < 870 && pt.y > 80 && pt.y < 640) ?? pts[0];
    if (!pickPt) throw new Error('Expected projected enclosure screen point');
    await page.mouse.click(pickPt.x, pickPt.y);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-selected-count', '1');
    await expect(groupRow).toHaveAttribute('data-selected', 'true');
    await expect(groupRow).toHaveAttribute('data-viewport-selected', 'true');
    await expect(groupRow).toHaveAttribute('data-collapsed', 'true');
    await expect(page.getByTestId('outliner-selection-count')).toHaveText('1 selected');
    await saveShot(page, 'app-01-parametric-selected-collapsed-desktop.png');

    // Click left collapse chevron -> expands children and preserves active selection on child body.
    await page.getByTestId(`outliner-toggle-${groupId}`).click();
    await expect(groupRow).toHaveAttribute('data-collapsed', 'false');
    const childBodyRows = page.locator(`[data-testid^="outliner-row-param-body:${inst.id}:"]`);
    await expect(childBodyRows.first()).toBeVisible();
    await expect(
      page.locator(`[data-testid^="outliner-row-param-body:${inst.id}:"][data-selected="true"]`),
    ).toHaveCount(1);
    await saveShot(page, 'app-02-parametric-expanded-desktop.png');

    // Click Parametric Enclosure parent row name -> selects the entire enclosure in viewport and highlights parent row.
    await page.getByTestId(`outliner-name-${groupId}`).click();
    const totalCount = Number(
      await page.getByTestId('world-view-canvas').getAttribute('data-solid-count'),
    );
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-selected-count',
      String(totalCount),
    );
    await expect(groupRow).toHaveAttribute('data-selected', 'true');

    // Collapse back with chevron -> stays selected.
    await page.getByTestId(`outliner-toggle-${groupId}`).click();
    await expect(groupRow).toHaveAttribute('data-collapsed', 'true');
    await expect(groupRow).toHaveAttribute('data-selected', 'true');
  });

  test('inner-screen: parametric combo defaults collapsed with >=44px left chevron and crease-safe selection', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(600_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);

    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await page.getByTestId('param-addon-def-parametric-enclosure').click();
    await page.getByTestId('param-addon-configure').click();
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);

    await expect
      .poll(
        async () => {
          const model = (await harness.readHarnessState()).model;
          return model?.status === 'ok' && model.shapes.length >= 5 ? model.shapes.length : 0;
        },
        { timeout: 120_000 },
      )
      .toBeGreaterThanOrEqual(5);

    const doc = await harness.readDocument();
    const inst = doc.parametricObjects?.[0];
    if (!inst) throw new Error('Expected Parametric Enclosure instance');
    const groupId = `param:${inst.id}`;

    await page.getByTestId('rail-pull-right').click();
    const panel = page.getByTestId('outliner-panel');
    await expect(panel).toBeVisible();

    const groupRow = page.getByTestId(`outliner-row-${groupId}`);
    await expect(groupRow).toHaveAttribute('data-collapsed', 'true');

    const panelBox = await panel.boundingBox();
    const visBox = await page.getByTestId(`outliner-vis-${groupId}`).boundingBox();
    const caretBox = await page.getByTestId(`outliner-toggle-${groupId}`).boundingBox();
    const nameBox = await page.getByTestId(`outliner-name-${groupId}`).boundingBox();
    const moreBox = await page.getByTestId(`outliner-more-${groupId}`).boundingBox();
    if (!panelBox || !visBox || !caretBox || !nameBox || !moreBox) {
      throw new Error('Missing inner-screen outliner boxes');
    }
    expect(panelBox.x).toBeGreaterThanOrEqual(380);
    expect(caretBox.width).toBeGreaterThanOrEqual(43.5);
    expect(caretBox.height).toBeGreaterThanOrEqual(43.5);
    expect(visBox.x).toBeLessThan(caretBox.x);
    expect(caretBox.x).toBeLessThan(nameBox.x);
    expect(moreBox.x + moreBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width + 1);

    // Tap Parametric Enclosure row -> highlights active-selected and selects enclosure in viewport.
    await page.getByTestId(`outliner-name-${groupId}`).tap();
    await expect(groupRow).toHaveAttribute('data-selected', 'true');
    await expect(groupRow).toHaveAttribute('data-viewport-selected', 'true');
    await expect(page.getByTestId('outliner-selection-count')).toHaveText('1 selected');
    await saveShot(page, 'app-03-parametric-inner-screen.png');

    // Tap left chevron -> expands without losing selection.
    await page.getByTestId(`outliner-toggle-${groupId}`).tap();
    await expect(groupRow).toHaveAttribute('data-collapsed', 'false');
    await expect(groupRow).toHaveAttribute('data-selected', 'true');
  });

  test('desktop: occluded see-through silhouette, Command Search Select all, mode persistence, and hidden ghost', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse silhouette journey.');
    test.setTimeout(600_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    // Wide low rear block (extrude 12 mm) + overlapping tall front occluder (extrude 45 mm) so the rear silhouette passes behind the front block.
    await drawAndExtrudeRect(page, driver, { dx: -180, dy: 90 }, { dx: 90, dy: -90 }, false);
    const canvas = page.getByTestId('world-view-canvas');
    await expect(canvas).toHaveAttribute('data-solid-count', '1', { timeout: 60_000 });
    await addSecondSketch(page);
    await page.getByTestId('rail-tool-sketch.rect').click();
    await expect(page.getByTestId('tool-popup')).toBeVisible();
    await driver.tap({ dx: -70, dy: 50 });
    await driver.tap({ dx: 20, dy: -30 });
    await page.getByTestId('tool-popup-apply').click();
    await page.getByTestId('rail-tool-sketch.rect').click();
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-panel')).toBeVisible();
    await page.getByTestId('extrude-op-new').click();
    await page.getByTestId('extrude-distance').click();
    await page.keyboard.type('45');
    await page.keyboard.press('Shift+Tab');
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expect(canvas).toHaveAttribute('data-solid-count', '2', { timeout: 60_000 });

    const [rearBodyId, frontBodyId] = bodyNodeIds(await harness.readDocument());
    if (!rearBodyId || !frontBodyId) throw new Error('Expected two overlapping body nodes');

    // Select rear body via Outliner -> baseline vs selected shows see-through occluded pixels inside front body bbox too.
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    const canvasBoxOcc = await canvas.boundingBox();
    if (!canvasBoxOcc) throw new Error('Missing occluded canvas box');
    const unselectedImg = decodePngRgba(await canvas.screenshot());
    await page.getByTestId(`outliner-name-${rearBodyId}`).click();
    await expect(canvas).toHaveAttribute('data-selected-outline-count', '1');
    const selectedRearImg = decodePngRgba(await canvas.screenshot());

    const scaleXOcc = selectedRearImg.width / Math.max(1, canvasBoxOcc.width);
    const scaleYOcc = selectedRearImg.height / Math.max(1, canvasBoxOcc.height);
    const orangeDeltaPx = countOrangeDeltaPixelsInRect(selectedRearImg, unselectedImg, {
      minX: 95 * scaleXOcc,
      maxX: 815 * scaleXOcc,
      minY: 95 * scaleYOcc,
      maxY: 620 * scaleYOcc,
    });
    expect(orangeDeltaPx).toBeGreaterThan(80);
    await saveShot(page, 'app-04-occluded-silhouette-desktop.png');

    // Hide rear body -> click hidden row in Outliner -> keeps persistent dashed orange ghost outline without unhiding.
    await page.getByTestId(`outliner-vis-${rearBodyId}`).click();
    await expect(canvas).toHaveAttribute('data-solid-count', '1');
    await page.getByTestId(`outliner-name-${rearBodyId}`).click();
    await expect(canvas).toHaveAttribute('data-ghost-outlines', '1');
    await page.getByTestId(`outliner-vis-${rearBodyId}`).click();
    await expect(canvas).toHaveAttribute('data-solid-count', '2');
    await expect(canvas).toHaveAttribute('data-ghost-outlines', '0');

    // Command Search -> Select all selects both bodies cleanly.
    await page.getByTestId('outliner-close').click();
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-search')).toBeVisible();
    await page.getByTestId('command-search-input').fill('Select all');
    await page.getByTestId('command-search-item-edit.selectAll').click();
    await expect(page.getByTestId('command-search')).toHaveCount(0);
    await expect(canvas).toHaveAttribute('data-selected-outline-count', '2');

    // Mode switch to Materials keeps orange outlines visible on selected bodies.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-materials').click();
    await expect(page.getByTestId('materials-panel')).toBeVisible();
    await expect(canvas).toHaveAttribute('data-selected-outline-count', '2');
  });
});
