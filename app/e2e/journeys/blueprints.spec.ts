import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.BLUEPRINTS_SHOT_DIR ?? '';

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function readBoxes(harness: HarnessClient) {
  const doc = await harness.readDocument();
  return doc.blueprints?.[0]?.boxes ?? [];
}

/** Counts dark (line) and light (paper) pixels of a box canvas; black-on-white means both exist and nothing is colored. */
async function inkStats(
  canvas: Locator,
): Promise<{ dark: number; light: number; colored: number }> {
  return canvas.evaluate((el) => {
    const c = el as HTMLCanvasElement;
    const ctx = c.getContext('2d');
    if (!ctx || c.width < 2) return { dark: 0, light: 0, colored: 0 };
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let dark = 0;
    let light = 0;
    let colored = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      if (Math.max(r, g, b) - Math.min(r, g, b) > 24) colored += 1;
      else if (r < 110) dark += 1;
      else if (r > 235) light += 1;
    }
    return { dark, light, colored };
  });
}

async function boxRects(page: Page, ids: readonly string[]) {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (const id of ids) {
    const rect = await page.getByTestId(`blueprint-box-${id}`).boundingBox();
    out.push({ x: rect?.x ?? -1, y: rect?.y ?? -1, w: rect?.width ?? -1, h: rect?.height ?? -1 });
  }
  return out;
}

async function holdRow(page: Page, locator: Locator, holdMs = 650): Promise<void> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('row has no box');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(holdMs);
  await page.mouse.up();
}

test.use({ actionTimeout: 15_000 });

test.describe('Part Mode Blueprints MVP', () => {
  test('desktop: white sheet, Outliner Blueprints folder, 3 auto-arranged line-drawing boxes, per-box ViewCube', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(420_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page, resolveAppEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-case-with-inserts').click();
    await page.getByTestId('param-addon-configure').click();
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await expect
      .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
        timeout: 120_000,
      })
      .toBe(3);

    // Entry: a Blueprints button below the Part tools; the normal Part view stays until pressed.
    await expect(page.getByTestId('blueprint-sheet')).toHaveCount(0);
    await expect(page.getByTestId('rail-blueprints')).toBeVisible();
    const undoBefore = (await harness.readHarnessState()).history?.undoDepth ?? 0;
    const camBefore = (await harness.readHarnessState()).camera;
    await page.getByTestId('rail-blueprints').click();
    const sheet = page.getByTestId('blueprint-sheet');
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId('rail-blueprint-new')).toBeVisible();
    await expect(page.getByTestId('rail-blueprint-add-box')).toBeVisible();
    await expect(page.getByTestId('rail-blueprint-back')).toBeVisible();
    await expect(page.getByTestId('rail-part-more')).toHaveCount(0);
    expect(await sheet.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
      'rgb(255, 255, 255)',
    );
    await expect(page.getByTestId('blueprint-sheet-hint')).toBeVisible();
    await saveShot(page, 'app-blueprints-01-white-sheet.png');

    // + adds Blueprint 1 into the Outliner's own Blueprints folder.
    await page.getByTestId('rail-blueprint-new').click();
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-row-blueprints-folder')).toBeVisible();
    await expect(page.locator('[data-testid^="outliner-row-blueprint:"]')).toHaveCount(1);
    await expect(page.locator('[data-testid^="outliner-row-blueprint:"]').first()).toContainText(
      'Blueprint 1',
    );
    await expect(page.getByTestId('blueprint-sheet-title')).toHaveText('Blueprint 1');

    // Add box adds an empty model box (auto-arranged centered).
    await page.getByTestId('rail-blueprint-add-box').click();
    let boxes = await readBoxes(harness);
    expect(boxes).toHaveLength(1);
    await expect(page.getByTestId(`blueprint-box-empty-${boxes[0]?.id ?? ''}`)).toBeVisible();

    // Press-and-hold a body row adds that model to the selected empty box as a line drawing.
    await page.locator('[data-testid^="outliner-toggle-param:"]').first().click();
    const bodyRows = page.locator('[data-testid^="outliner-row-param-body:"]');
    await expect(bodyRows)
      .toHaveCount(3, { timeout: 30_000 })
      .catch((error: unknown) => {
        throw new Error(`${String(error)}\nPAGE ERRORS: ${errors.join(' | ')}`);
      });
    await holdRow(page, bodyRows.nth(0));
    await expect
      .poll(async () => (await readBoxes(harness))[0]?.modelRowId ?? null, { timeout: 15_000 })
      .not.toBeNull();
    const canvas1 = page.getByTestId(`blueprint-box-canvas-${boxes[0]?.id ?? ''}`);
    await expect(canvas1).toBeVisible();
    await expect
      .poll(async () => (await inkStats(canvas1)).dark, { timeout: 30_000 })
      .toBeGreaterThan(50);
    const ink = await inkStats(canvas1);
    expect(ink.light).toBeGreaterThan(ink.dark);
    expect(ink.colored).toBeLessThan((ink.dark + ink.light) * 0.05);

    // Two more holds fill a 2nd and 3rd box automatically (up to three).
    await holdRow(page, bodyRows.nth(1));
    await holdRow(page, bodyRows.nth(2));
    await expect.poll(async () => (await readBoxes(harness)).length, { timeout: 15_000 }).toBe(3);
    boxes = await readBoxes(harness);
    expect(boxes.every((b) => b.modelRowId !== null)).toBe(true);
    expect(new Set(boxes.map((b) => b.modelRowId)).size).toBe(3);
    await expect(sheet).toHaveAttribute('data-box-count', '3');
    const ids = boxes.map((b) => b.id);
    const rects = await boxRects(page, ids);
    const [r0, r1, r2] = rects;
    if (!r0 || !r1 || !r2) throw new Error('expected 3 box rects');
    // Auto-arrange: two on top (same row), one centered below, no overlaps.
    expect(Math.abs(r0.y - r1.y)).toBeLessThan(2);
    expect(r2.y).toBeGreaterThan(r0.y + r0.h - 2);
    const sheetBox = await page.locator('.blueprint-sheet__area').boundingBox();
    const midX = (sheetBox?.x ?? 0) + (sheetBox?.width ?? 0) / 2;
    expect(Math.abs(r2.x + r2.w / 2 - midX)).toBeLessThan(3);
    for (const id of ids) {
      await expect
        .poll(async () => (await inkStats(page.getByTestId(`blueprint-box-canvas-${id}`))).dark, {
          timeout: 30_000,
        })
        .toBeGreaterThan(50);
    }

    // A 4th box or model shows the small 3-model cap notice.
    await page.getByTestId('rail-blueprint-add-box').click();
    await expect(page.getByTestId('blueprint-cap-notice')).toBeVisible();
    expect(await readBoxes(harness)).toHaveLength(3);
    await saveShot(page, 'app-blueprints-02-three-line-drawing-boxes.png');
    await page.getByTestId('outliner-close').click();
    await expect(page.getByTestId('outliner-panel')).toHaveCount(0);

    // Each box has its own 3D view: select box 1, click Top on the main ViewCube; only box 1 changes.
    const dirOf = async (index: number) => (await readBoxes(harness))[index]?.view.dir;
    const before2 = await dirOf(1);
    const before3 = await dirOf(2);
    await page.getByTestId(`blueprint-box-${ids[0] ?? ''}`).click();
    await expect(page.getByTestId(`blueprint-box-${ids[0] ?? ''}`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    await page.getByTestId('view-cube-face-top').click();
    await expect
      .poll(async () => Math.abs((await dirOf(0))?.z ?? 0), { timeout: 10_000 })
      .toBeGreaterThan(0.98);
    expect(await dirOf(1)).toEqual(before2);
    expect(await dirOf(2)).toEqual(before3);
    await saveShot(page, 'app-blueprints-03-box1-top-view-into-case.png');

    // Selecting another box snaps the ViewCube/camera to that box's own (different) view.
    await page.getByTestId(`blueprint-box-${ids[1] ?? ''}`).click();
    await expect(page.getByTestId(`blueprint-box-${ids[1] ?? ''}`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    await expect
      .poll(async () => {
        const cam = (await harness.readHarnessState()).camera;
        return Math.abs(
          (cam.position.z - cam.target.z) /
            Math.hypot(
              cam.position.x - cam.target.x,
              cam.position.y - cam.target.y,
              cam.position.z - cam.target.z,
            ),
        );
      })
      .toBeLessThan(0.95);
    // Front view on box 2, then back to box 1: the cube snaps to box 1's Top view again.
    await page.getByTestId('view-cube-face-front').click();
    await expect
      .poll(async () => Math.abs((await dirOf(1))?.y ?? 0), { timeout: 10_000 })
      .toBeGreaterThan(0.98);
    await page.getByTestId(`blueprint-box-${ids[0] ?? ''}`).click();
    await expect
      .poll(async () => {
        const cam = (await harness.readHarnessState()).camera;
        return (
          Math.abs(cam.position.z - cam.target.z) /
          Math.hypot(
            cam.position.x - cam.target.x,
            cam.position.y - cam.target.y,
            cam.position.z - cam.target.z,
          )
        );
      })
      .toBeGreaterThan(0.98);
    await saveShot(page, 'app-blueprints-04-viewcube-snapped-to-box1.png');

    // Camera moves (wheel zoom, pan, and Top-locked Ortho) never move the sheet layout.
    const rectsBefore = await boxRects(page, ids);
    await page.mouse.move(640, 360);
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(200);
    expect(await boxRects(page, ids)).toEqual(rectsBefore);

    await page.keyboard.down('Shift');
    await page.mouse.move(640, 360);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(740, 410, { steps: 4 });
    await page.mouse.up({ button: 'middle' });
    await page.keyboard.up('Shift');
    await page.waitForTimeout(200);
    expect(await boxRects(page, ids)).toEqual(rectsBefore);

    await page.getByTestId('view-cube-ortho').click();
    await page.getByTestId('view-cube-face-top').click();
    await page.waitForTimeout(200);
    expect(await boxRects(page, ids)).toEqual(rectsBefore);
    await expect
      .poll(async () => Math.abs((await dirOf(0))?.z ?? 0), { timeout: 10_000 })
      .toBeGreaterThan(0.98);

    // Back to Part restores the normal Part view and camera; the sheet adds no undo steps for views.
    await page.getByTestId('rail-blueprint-back').click();
    await expect(page.getByTestId('blueprint-sheet')).toHaveCount(0);
    await expect(page.getByTestId('rail-part-more')).toBeVisible();
    const camAfter = (await harness.readHarnessState()).camera;
    expect(camAfter.position).toEqual(camBefore.position);
    const undoAfter = (await harness.readHarnessState()).history?.undoDepth ?? 0;
    expect(undoAfter - undoBefore).toBeLessThanOrEqual(5);

    // The sheet survives a reopen with the same boxes and drawings.
    await page.getByTestId('rail-blueprints').click();
    await expect(page.getByTestId('blueprint-sheet')).toHaveAttribute('data-box-count', '3');
    await expect
      .poll(
        async () => (await inkStats(page.getByTestId(`blueprint-box-canvas-${ids[0] ?? ''}`))).dark,
        {
          timeout: 30_000,
        },
      )
      .toBeGreaterThan(50);
    expect(errors).toEqual([]);
  });

  test('inner screen: Blueprints rail and sheet keep 44 px targets left of the fold crease', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner screen flow');
    await gotoApp(page, resolveAppEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await page.getByTestId('mode-dropdown').tap();
    await page.getByTestId('mode-part').tap();
    await page.getByTestId('rail-blueprints').tap();
    await expect(page.getByTestId('blueprint-sheet')).toBeVisible();
    for (const id of ['rail-blueprint-new', 'rail-blueprint-add-box', 'rail-blueprint-back']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box?.height ?? 0, ` height`).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0, ` width`).toBeGreaterThanOrEqual(44);
      expect((box?.x ?? 999) + (box?.width ?? 999), ` left of fold`).toBeLessThanOrEqual(376);
    }
    await page.getByTestId('rail-blueprint-new').tap();
    await page.getByTestId('rail-blueprint-add-box').tap();
    await page.getByTestId('rail-blueprint-add-box').tap();
    await expect(page.getByTestId('blueprint-sheet')).toHaveAttribute('data-box-count', '2');
    const boxes = await readBoxes(harness);
    const rects = await boxRects(
      page,
      boxes.map((b) => b.id),
    );
    const [r0, r1] = rects;
    if (!r0 || !r1) throw new Error('expected 2 box rects');
    expect(Math.abs(r0.y - r1.y)).toBeLessThan(2);
    expect(r0.x + r0.w).toBeLessThan(r1.x);
    await page.getByTestId('rail-pull-right').tap();
    await expect(page.getByTestId('outliner-row-blueprints-folder')).toBeVisible();
    await expect(page.locator('[data-testid^="outliner-row-blueprint:"]')).toHaveCount(1);
    await saveShot(page, 'app-blueprints-inner-01-sheet-two-boxes.png');
    await page.getByTestId('rail-blueprint-back').tap();
    await expect(page.getByTestId('blueprint-sheet')).toHaveCount(0);
  });
});
