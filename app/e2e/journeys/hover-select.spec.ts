import { expect, test, type Page } from '@playwright/test';
import { collectComponentAnd2DSketchIds, type ProjectDocument } from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver, type InputDriver } from '../drivers';
import { resolveCanvasPoint } from '../drivers/types';
import { pickSelectMode } from '../drivers/selectOptions';

const KERNEL_WAIT_MS = 480_000;
// The extruded rectangle spans dx 0..120, dy -80..0 from the canvas centre.
const BODY_CENTER = { dx: 60, dy: -40 } as const;
// Points along the front-bottom edge of the iso-view body (the sketch rectangle's edge is there too).
const EDGE_SCAN = [-4, 0, 4, 8].flatMap((d) => [
  { dx: 113 + d, dy: 29 + d },
  { dx: 113 + d, dy: 29 - d },
  { dx: 100 + d, dy: 22 },
]);

function childIds(doc: ProjectDocument, kind: 'sketch' | 'body'): string[] {
  if (kind === 'sketch') {
    const allowed = new Set(collectComponentAnd2DSketchIds(doc));
    return Object.keys(doc.nodes).filter((id) => allowed.has(id));
  }
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  return comp.childIds.filter((id) => doc.nodes[id]?.kind === kind);
}

async function drawAndExtrude(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.rect').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

/** Hovers each point in turn and returns the first non-empty hover kind (or ''). */
async function hoverKindNear(
  page: Page,
  driver: InputDriver,
  points: readonly { dx: number; dy: number }[],
): Promise<string> {
  for (const point of points) {
    await driver.hover(point);
    const kind = await page.getByTestId('world-view-canvas').getAttribute('data-hover-kind');
    if (kind === 'edge' || kind === 'vertex') return kind;
  }
  return '';
}

async function extrudedBody(page: Page, driver: InputDriver) {
  await gotoApp(page);
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
  await drawAndExtrude(page, driver);
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
    timeout: 60_000,
  });
  return harness;
}

test.describe('hover to select and Select other', () => {
  test('mouse: hover lights and labels the element, Auto picks faces and edges, Select other lists ghosts', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(600_000);
    const driver = await createInputDriver(page, testInfo);
    const harness = await extrudedBody(page, driver);
    const canvas = page.getByTestId('world-view-canvas');
    const chip = page.getByTestId('pick-chip');

    // Body level (the default): the whole body lights and the chip names it.
    await driver.hover(BODY_CENTER);
    await expect(canvas).toHaveAttribute('data-hover-kind', 'body');
    await expect(chip).toContainText('Extrude');
    await page.screenshot({ path: testInfo.outputPath('hover-body.png') });
    await page.mouse.move(5, 5);
    await expect(canvas).toHaveAttribute('data-hover-kind', '');
    await expect(chip).toHaveCount(0);

    // Auto level: the face under the pointer, or the edge when near one.
    await pickSelectMode(page, 'auto');
    await driver.hover(BODY_CENTER);
    await expect(canvas).toHaveAttribute('data-hover-kind', 'face');
    await expect(chip).toContainText('face');
    await page.screenshot({ path: testInfo.outputPath('hover-auto-face.png') });
    await expect.poll(() => hoverKindNear(page, driver, EDGE_SCAN)).toMatch(/edge|vertex/);
    await pickSelectMode(page, 'body');

    // Shift+click adds, and removes an element that is already selected.
    const at = await resolveCanvasPoint(page, BODY_CENTER);
    await page.mouse.click(at.x, at.y);
    await expect(canvas).toHaveAttribute('data-selected-count', '1');
    await page.keyboard.down('Shift');
    await page.mouse.click(at.x, at.y);
    await page.keyboard.up('Shift');
    await expect(canvas).toHaveAttribute('data-selected-count', '0');

    // Turn the sketch's eye on, then Select other at its edge lists the ghost sketch and the body.
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    const sketchId = childIds(await harness.readDocument(), 'sketch')[0] ?? '';
    await page.getByTestId(`outliner-vis-${sketchId}`).click();
    await expect(canvas).toHaveAttribute('data-ghost-lines', '4');
    const edge = await resolveCanvasPoint(page, { dx: 113, dy: 29 });
    await page.mouse.click(edge.x, edge.y, { button: 'right' });
    await page.getByTestId('canvas-ctx-select-other').click();
    const menu = page.getByTestId('select-other-menu');
    await expect(menu).toBeVisible();
    await expect(menu).toContainText('sketch');
    await expect(menu).toContainText('Extrude');
    await page.screenshot({ path: testInfo.outputPath('select-other-menu.png') });
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    await expect(canvas).toHaveAttribute('data-selected-count', /^[01]$/);
    // Esc closes the list without picking.
    await page.mouse.click(edge.x, edge.y, { button: 'right' });
    await page.getByTestId('canvas-ctx-select-other').click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });

  test('touch: a held finger lights the element under it, lifting picks it', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(600_000);
    const driver = await createInputDriver(page, testInfo);
    await extrudedBody(page, driver);
    const canvas = page.getByTestId('world-view-canvas');
    const cdp = await page.context().newCDPSession(page);
    const at = await resolveCanvasPoint(page, BODY_CENTER);
    const touch = { x: at.x, y: at.y, id: 1 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch] });
    await expect(canvas).toHaveAttribute('data-hover-kind', 'body');
    await expect(page.getByTestId('pick-chip')).toContainText('Extrude');
    await page.screenshot({ path: testInfo.outputPath('touch-hold-hover.png') });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(canvas).toHaveAttribute('data-selected-count', '1');
    await expect(canvas).toHaveAttribute('data-hover-kind', '');
    await expect(page.getByTestId('pick-chip')).toHaveCount(0);

    // Dragging off turns the hold into a box drag: the label goes away.
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch] });
    await expect(page.getByTestId('pick-chip')).toBeVisible();
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ ...touch, x: touch.x + 60, y: touch.y + 60 }],
    });
    await expect(page.getByTestId('pick-chip')).toHaveCount(0);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    // A long-press opens the canvas menu; its Select other… lists what is under the finger.
    await driver.longPress?.(BODY_CENTER);
    await page.getByTestId('canvas-ctx-select-other').click();
    await expect(page.getByTestId('select-other-menu')).toBeVisible();
    await expect(page.getByTestId('select-other-row-0')).toContainText('Extrude');
    await page.screenshot({ path: testInfo.outputPath('touch-select-other.png') });
  });
});
