import { expect, test, type Page } from '@playwright/test';
import type { PlaneNode, SketchNode } from '@3da/core';
import { createHarnessClient, createInputDriver, gotoApp, type InputDriver } from '../drivers';
import { resolveCanvasPoint } from '../drivers/types';

async function drawRect(
  page: Page,
  driver: InputDriver,
  a: { dx: number; dy: number },
  b: { dx: number; dy: number },
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap(a);
  await driver.tap(b);
  await page.getByTestId('tool-popup-apply').click();
}

async function activeSketch(
  harness: ReturnType<typeof createHarnessClient>,
): Promise<{ sketch: SketchNode; plane: PlaneNode }> {
  const doc = await harness.readDocument();
  const sketch = doc.activeSketchId ? doc.nodes[doc.activeSketchId] : undefined;
  if (sketch?.kind !== 'sketch') throw new Error('no active sketch');
  const plane = doc.nodes[sketch.planeId];
  if (plane?.kind !== 'plane') throw new Error('no plane');
  return { sketch, plane };
}

test.describe('CH-SKETCH-PART-BATCH: sketch rails, planes, selection, Array', () => {
  test('Node is the first Sketch left-rail tool, the right rail has Array and no Node (spb2-02)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await expect(page.getByTestId('rail-tool-sketch.node')).toBeVisible();
    await expect(page.getByTestId('rail-node')).toHaveCount(0);
    await expect(page.getByTestId('rail-array')).toBeVisible();
    const nodeBox = await page.getByTestId('rail-tool-sketch.node').boundingBox();
    const lineBox = await page.getByTestId('rail-tool-sketch.line').boundingBox();
    expect(nodeBox && lineBox && nodeBox.y < lineBox.y).toBe(true);
    await page.getByTestId('rail-tool-sketch.node').click();
    await expect(page.getByTestId('rail-tool-sketch.node')).toHaveAttribute('aria-pressed', 'true');
  });

  test('New sketch lists six base planes and the Bottom plane faces -Z (spb2-01)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await page.getByTestId('bottom-tab-add').click();
    await expect(page.getByTestId('new-sketch-six-planes')).toBeVisible();
    for (const slug of ['xy', 'xy-bottom', 'xz', 'xz-front', 'yz', 'yz-left']) {
      await expect(page.getByTestId(`new-sketch-plane-${slug}`)).toBeVisible();
    }
    await page.getByTestId('new-sketch-plane-xy-bottom').click();
    await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
    const { plane } = await activeSketch(harness);
    expect(plane.normal).toEqual({ x: 0, y: 0, z: -1 });
    expect(plane.xAxis).toEqual({ x: 1, y: 0, z: 0 });
    const firstId = plane.id;
    // The same opposite plane node is reused for the next Bottom sketch.
    await page.getByTestId('bottom-tab-add').click();
    await page.getByTestId('new-sketch-plane-xy-bottom').click();
    expect((await activeSketch(harness)).plane.id).toBe(firstId);
    // Front and Left too.
    await page.getByTestId('bottom-tab-add').click();
    await page.getByTestId('new-sketch-plane-xz-front').click();
    expect((await activeSketch(harness)).plane.normal).toEqual({ x: 0, y: -1, z: 0 });
    await page.getByTestId('bottom-tab-add').click();
    await page.getByTestId('new-sketch-plane-yz-left').click();
    expect((await activeSketch(harness)).plane.normal).toEqual({ x: -1, y: 0, z: 0 });
  });

  test('OK in a sketch tool commits the shape and returns to Select (spb2-05)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    await gotoApp(page);
    const driver = await createInputDriver(page, info);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await drawRect(page, driver, { dx: -100, dy: -60 }, { dx: 100, dy: 60 });
    await expect(page.getByTestId('tool-popup')).toHaveCount(0);
    await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('rail-tool-sketch.rect')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    const { sketch } = await activeSketch(harness);
    expect(Object.values(sketch.entities).filter((e) => e.kind === 'line')).toHaveLength(4);
  });

  test('double-click on an edge, a node or the fill selects the whole closed shape (spb2-04)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    await gotoApp(page);
    const driver = await createInputDriver(page, info);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await drawRect(page, driver, { dx: -100, dy: -60 }, { dx: 100, dy: 60 });
    const pill = page.getByTestId('status-pill');

    const edge = await resolveCanvasPoint(page, { dx: 0, dy: -60 });
    await page.mouse.dblclick(edge.x, edge.y);
    await expect(pill).toContainText('4 selected');

    await page.mouse.click(edge.x, edge.y - 150); // empty canvas clears
    await expect(pill).not.toContainText('selected');

    const corner = await resolveCanvasPoint(page, { dx: 100, dy: 60 });
    await page.mouse.dblclick(corner.x, corner.y);
    await expect(pill).toContainText('4 selected');

    await page.mouse.click(edge.x, edge.y - 150);
    const fill = await resolveCanvasPoint(page, { dx: 40, dy: 10 });
    await page.mouse.dblclick(fill.x, fill.y);
    await expect(pill).toContainText('4 selected');
  });

  test('right-click on a sketch shape selects it and offers Delete as one undo step (spb2-03)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    await gotoApp(page);
    const driver = await createInputDriver(page, info);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await drawRect(page, driver, { dx: -100, dy: -60 }, { dx: 100, dy: 60 });
    const edge = await resolveCanvasPoint(page, { dx: 0, dy: -60 });
    await page.mouse.dblclick(edge.x, edge.y);
    await page.mouse.click(edge.x, edge.y, { button: 'right' });
    await expect(page.getByTestId('canvas-context-menu')).toBeVisible();
    const del = page.getByTestId('canvas-ctx-delete');
    await expect(del).toBeVisible();
    // Delete is the last row of the menu.
    const items = page.getByTestId('canvas-context-menu').locator('[role="menuitem"]');
    await expect(items.last()).toHaveAttribute('data-testid', 'canvas-ctx-delete');
    await del.click();
    expect(
      Object.values((await activeSketch(harness)).sketch.entities).filter((e) => e.kind === 'line'),
    ).toHaveLength(0);
    await page.getByTestId('rail-undo').click();
    expect(
      Object.values((await activeSketch(harness)).sketch.entities).filter((e) => e.kind === 'line'),
    ).toHaveLength(4);
  });

  test('closed shapes keep their fill in the rotated 3D view (live bug)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    await gotoApp(page);
    const driver = await createInputDriver(page, info);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await drawRect(page, driver, { dx: -100, dy: -60 }, { dx: 100, dy: 60 });
    await driver.viewOrbit({ dx: 0, dy: 250 }, { dx: 120, dy: -160 });
    const region = page.locator('[data-testid^="off-axis-profile-region"]').first();
    await expect(region).toBeAttached();
    // The fill is an SVG above the WebGL canvas (z-index 2 over the world view's 1).
    const z = await region.evaluate((el) => {
      const svg = el.closest('svg');
      return svg ? getComputedStyle(svg).zIndex : '0';
    });
    expect(Number(z)).toBeGreaterThan(1);
  });

  test('Array copies the selected sketch geometry as one undo step (spb2-10)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    await gotoApp(page);
    const driver = await createInputDriver(page, info);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await drawRect(page, driver, { dx: -140, dy: -60 }, { dx: -60, dy: 0 });

    // Nothing selected: the button asks for a selection and opens no card.
    await page.getByTestId('rail-array').click();
    await expect(page.getByTestId('array-panel')).toHaveCount(0);

    const edge = await resolveCanvasPoint(page, { dx: -100, dy: -60 });
    await page.mouse.dblclick(edge.x, edge.y);
    await expect(page.getByTestId('status-pill')).toContainText('4 selected');
    await page.getByTestId('rail-array').click();
    await expect(page.getByTestId('array-panel')).toBeVisible();
    await page.getByTestId('array-count-x').fill('3');
    await page.getByTestId('array-spacing-x').fill('30');
    await page.getByTestId('array-count-y').fill('2');
    await page.getByTestId('array-spacing-y').fill('25');
    await expect(page.getByTestId('array-summary')).toContainText('5 copies');
    await expect(page.getByTestId('array-preview-copy')).toHaveCount(20);
    await page.getByTestId('array-apply').click();
    await expect(page.getByTestId('array-panel')).toHaveCount(0);
    const lines = () =>
      activeSketch(harness).then(({ sketch }) =>
        Object.values(sketch.entities).filter((e) => e.kind === 'line'),
      );
    expect(await lines()).toHaveLength(24);
    await page.getByTestId('rail-undo').click();
    expect(await lines()).toHaveLength(4);
  });
});
