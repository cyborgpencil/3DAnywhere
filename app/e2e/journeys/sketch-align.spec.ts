import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { ProjectDocument, SketchNode } from '@3da/core';
import { createHarnessClient, createInputDriver, enterNumericValue, gotoApp } from '../drivers';

const RAIL = 'rail-align';

function openSketch(doc: ProjectDocument, space: 'planar' | '3d'): SketchNode | null {
  const sketch = Object.values(doc.nodes).find(
    (node): node is SketchNode =>
      node.kind === 'sketch' && (space === '3d' ? node.space === '3d' : node.space !== '3d'),
  );
  return sketch ?? null;
}

function circleCenter(
  doc: ProjectDocument,
  space: 'planar' | '3d' = 'planar',
): { x: number; y: number; diameter: number } | null {
  const sketch = openSketch(doc, space);
  if (!sketch) return null;
  const circle = Object.values(sketch.entities).find((entity) => entity.kind === 'circle');
  if (circle?.kind !== 'circle') return null;
  const center = sketch.entities[circle.centerPointId];
  if (center?.kind !== 'point') return null;
  return { x: center.xMm, y: center.yMm, diameter: circle.diameterMm };
}

function lineEnds(
  doc: ProjectDocument,
  space: 'planar' | '3d' = 'planar',
): { x0: number; y0: number; x1: number; y1: number } | null {
  const sketch = openSketch(doc, space);
  if (!sketch) return null;
  const line = Object.values(sketch.entities).find((entity) => entity.kind === 'line');
  if (line?.kind !== 'line') return null;
  const start = sketch.entities[line.startPointId];
  const end = sketch.entities[line.endPointId];
  if (start?.kind !== 'point' || end?.kind !== 'point') return null;
  return { x0: start.xMm, y0: start.yMm, x1: end.xMm, y1: end.yMm };
}

async function expectAlignButton(page: Page, testInfo: TestInfo): Promise<void> {
  const button = page.getByTestId(RAIL);
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeVisible();
  if (!testInfo.project.name.startsWith('inner-screen')) return;
  const box = await button.boundingBox();
  const viewport = page.viewportSize();
  expect(box).not.toBeNull();
  expect(viewport).not.toBeNull();
  if (!box || !viewport) return;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);
  const fold = viewport.width / 2;
  const clearOfFold = box.x >= fold + 8 || box.x + box.width <= fold - 8;
  expect(clearOfFold).toBe(true);
}

test.describe('Sketch Align button and circle-to-edge', () => {
  test('Align stays on the right rail in Sketch with sketch3d on and off, and in 3D sketch', async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000);
    const driver = await createInputDriver(page, testInfo);
    try {
      await gotoApp(page, '/?3da-test=1&flag-sketch3d=1');
      const harness = createHarnessClient(page);
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await expectAlignButton(page, testInfo);

      await harness.reset({ deterministicIds: true, withActiveSketch: false });
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-sketch').click();
      await page.getByTestId('sketch-anywhere-3d').click();
      await expect(page.getByTestId('sketch-3d-strip')).toBeVisible({ timeout: 20_000 });
      await expectAlignButton(page, testInfo);

      await gotoApp(page, '/?3da-test=1&flag-sketch3d=0');
      const off = createHarnessClient(page);
      await off.reset({ deterministicIds: true, withActiveSketch: true });
      await expectAlignButton(page, testInfo);
      await expect(page.getByTestId('sketch-anywhere-3d')).toHaveCount(0);
    } finally {
      await driver.dispose();
    }
  });

  test('aligns a circle bottom to a straight edge, shows the ghost, and undoes in one step', async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await gotoApp(page);
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: -160, dy: 80 });
      await driver.tap({ dx: 160, dy: 80 });
      await page.getByTestId('tool-popup-apply').click();

      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 0, dy: -60 });
      await page.getByTestId('popup-field-diameter').click();
      await enterNumericValue(page, driver.kind, '10', 'done');
      await page.getByTestId('tool-popup-apply').click();

      const before = circleCenter(await harness.readDocument());
      expect(before?.diameter).toBeCloseTo(10, 1);
      expect(before?.y).toBeGreaterThan(0);

      await page.getByTestId(RAIL).click();
      await expect(page.getByTestId('align-panel')).toBeVisible();
      await driver.tap({ dx: 0, dy: -40 });
      // Off the midpoint glyph so the line itself is picked on touch.
      await driver.tap({ dx: 70, dy: 80 });
      await expect(page.getByTestId('align-quad-bottom')).toHaveClass(/align-chip--on/);
      await expect(page.getByTestId('align-guide-overlay')).toBeVisible();
      await expect(page.getByTestId('align-sketch-ghost')).toBeVisible();

      if (testInfo.project.name.startsWith('inner-screen')) {
        const panel = await page.getByTestId('align-panel').boundingBox();
        const viewport = page.viewportSize();
        expect(panel).not.toBeNull();
        expect(viewport).not.toBeNull();
        if (panel && viewport) {
          expect(panel.x + panel.width).toBeLessThanOrEqual(viewport.width / 2 - 8);
        }
        for (const id of ['align-quad-bottom', 'align-apply', 'align-cancel']) {
          const box = await page.getByTestId(id).boundingBox();
          expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
        const offsetRow = await page.getByTestId('align-offset-input').evaluate((el) => {
          const row = el.closest('.align-offset-row') ?? el;
          return row.getBoundingClientRect().height;
        });
        expect(offsetRow).toBeGreaterThanOrEqual(44);
      }

      await page.getByTestId('align-apply').click();
      await expect(page.getByTestId('align-panel')).toHaveCount(0);
      const after = circleCenter(await harness.readDocument());
      expect(after?.diameter).toBeCloseTo(10, 1);
      expect(after?.y).toBeCloseTo(-15, 1);
      const sketch = Object.values((await harness.readDocument()).nodes).find(
        (node): node is SketchNode => node.kind === 'sketch',
      );
      const tangent = Object.values(sketch?.constraints ?? {}).find((c) => c.kind === 'tangent');
      expect(tangent).toBeTruthy();

      await page.getByTestId('rail-undo').click();
      const undone = circleCenter(await harness.readDocument());
      expect(undone?.y).toBeCloseTo(before?.y ?? 0, 1);
    } finally {
      await driver.dispose();
    }
  });

  test('Move gizmo translates a selected circle and keeps its radius', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    const moveCircle = async (space: 'planar' | '3d'): Promise<void> => {
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: -80, dy: 80 });
      await driver.tap({ dx: 80, dy: 80 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 0, dy: -60 });
      await page.getByTestId('popup-field-diameter').click();
      await enterNumericValue(page, driver.kind, '10', 'done');
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-select').click();
      await driver.tap({ dx: 0, dy: -40 });
      await page.getByTestId('rail-move').click();
      await expect(page.getByTestId('move-gizmo-layer')).toBeVisible();
      await expect(page.getByTestId('move-panel')).toBeVisible();
      const before = circleCenter(await harness.readDocument(), space);
      const fixed = lineEnds(await harness.readDocument(), space);
      expect(before?.diameter).toBeCloseTo(10, 1);
      expect(fixed).not.toBeNull();
      await page.getByTestId('move-y').click();
      if (driver.kind === 'mouse') {
        await enterNumericValue(page, 'mouse', '10', 'apply');
      } else {
        await enterNumericValue(page, driver.kind, '10', 'done');
        await page.getByTestId('move-apply').click();
      }
      await expect(page.getByTestId('move-panel')).toHaveCount(0);
      const after = circleCenter(await harness.readDocument(), space);
      const still = lineEnds(await harness.readDocument(), space);
      expect(after?.diameter).toBeCloseTo(10, 1);
      expect(after?.x).toBeCloseTo(before?.x ?? 0, 1);
      expect(after?.y).toBeCloseTo((before?.y ?? 0) + 10, 1);
      expect(still).toEqual(fixed);
      await page.getByTestId('rail-undo').click();
      const undone = circleCenter(await harness.readDocument(), space);
      expect(undone?.y).toBeCloseTo(before?.y ?? 0, 1);
    };
    try {
      for (const url of ['/?3da-test=1&flag-sketch3d=1', '/?3da-test=1&flag-sketch3d=0']) {
        await gotoApp(page, url);
        await harness.reset({ deterministicIds: true, withActiveSketch: true });
        await moveCircle('planar');
      }
    } finally {
      await driver.dispose();
    }
  });

  test('Move drops a tangent when a drawn circle leaves the edge, and undo restores it', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    const tangentCount = async (): Promise<number> => {
      const sketch = openSketch(await harness.readDocument(), 'planar');
      if (!sketch) return 0;
      return Object.values(sketch.constraints).filter((constraint) => constraint.kind === 'tangent')
        .length;
    };
    try {
      for (const url of ['/?3da-test=1&flag-sketch3d=1', '/?3da-test=1&flag-sketch3d=0']) {
        await gotoApp(page, url);
        await harness.reset({ deterministicIds: true, withActiveSketch: true });
        await page.getByTestId('rail-tool-sketch.line').click();
        await driver.tap({ dx: -160, dy: 80 });
        await driver.tap({ dx: 160, dy: 80 });
        await page.getByTestId('tool-popup-apply').click();
        await page.getByTestId('rail-tool-sketch.circle').click();
        await driver.tap({ dx: 0, dy: -60 });
        await page.getByTestId('popup-field-diameter').click();
        await enterNumericValue(page, driver.kind, '10', 'done');
        await page.getByTestId('tool-popup-apply').click();
        await page.getByTestId(RAIL).click();
        await driver.tap({ dx: 0, dy: -40 });
        await driver.tap({ dx: 70, dy: 80 });
        await page.getByTestId('align-apply').click();
        await expect(page.getByTestId('align-panel')).toHaveCount(0);
        const aligned = circleCenter(await harness.readDocument());
        const fixed = lineEnds(await harness.readDocument());
        expect(aligned?.y).toBeCloseTo(-15, 1);
        expect(await tangentCount()).toBe(1);
        await page.getByTestId('rail-select').click();
        // Top of the circle: the center tag and the tangent glyph sit on the line.
        await driver.tap({ dx: 0, dy: 40 });
        await page.getByTestId('rail-move').click();
        await expect(page.getByTestId('move-gizmo-layer')).toBeVisible();
        await page.getByTestId('move-y').click();
        if (driver.kind === 'mouse') {
          await enterNumericValue(page, 'mouse', '10', 'apply');
        } else {
          await enterNumericValue(page, driver.kind, '10', 'done');
          await page.getByTestId('move-apply').click();
        }
        await expect(page.getByTestId('toast-bar')).toContainText('Tangent to Line 1 removed');
        const after = circleCenter(await harness.readDocument());
        expect(after?.diameter).toBeCloseTo(10, 1);
        expect(after?.y).toBeCloseTo(-5, 1);
        expect(lineEnds(await harness.readDocument())).toEqual(fixed);
        expect(await tangentCount()).toBe(0);
        await page.getByTestId('rail-undo').click();
        await expect(page.getByTestId('toast-bar')).toHaveCount(0);
        const undone = circleCenter(await harness.readDocument());
        expect(undone?.y).toBeCloseTo(-15, 1);
        expect(await tangentCount()).toBe(1);
        await page.getByTestId('rail-redo').click();
        await expect(page.getByTestId('toast-bar')).toHaveCount(0);
        const redone = circleCenter(await harness.readDocument());
        expect(redone?.y).toBeCloseTo(-5, 1);
        expect(await tangentCount()).toBe(0);
        await page.getByTestId('rail-undo').click();
        expect(circleCenter(await harness.readDocument())?.y).toBeCloseTo(-15, 1);
        expect(await tangentCount()).toBe(1);
      }
    } finally {
      await driver.dispose();
    }
  });

  test('Extrude of a moved circle is centered on the circle', async ({ page }, testInfo) => {
    test.setTimeout(300_000);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      for (const url of ['/?3da-test=1&flag-sketch3d=1', '/?3da-test=1&flag-sketch3d=0']) {
        await gotoApp(page, url);
        await harness.reset({ deterministicIds: true, withActiveSketch: true });
        await page.getByTestId('rail-tool-sketch.circle').click();
        await driver.tap({ dx: 0, dy: 0 });
        await page.getByTestId('popup-field-diameter').click();
        await enterNumericValue(page, driver.kind, '10', 'done');
        await page.getByTestId('tool-popup-apply').click();
        await page.getByTestId('rail-select').click();
        await driver.tap({ dx: 20, dy: 0 });
        await page.getByTestId('rail-move').click();
        await expect(page.getByTestId('move-gizmo-layer')).toBeVisible();
        await page.getByTestId('move-y').click();
        if (driver.kind === 'mouse') {
          await enterNumericValue(page, 'mouse', '20', 'apply');
        } else {
          await enterNumericValue(page, driver.kind, '20', 'done');
          await page.getByTestId('move-apply').click();
        }
        const center = circleCenter(await harness.readDocument());
        expect(center?.y).toBeCloseTo(20, 1);
        expect(center?.diameter).toBeCloseTo(10, 1);
        await page.getByTestId('mode-dropdown').click();
        await page.getByTestId('mode-part').click();
        await harness.startKernel();
        await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
          timeout: 120_000,
        });
        await page.getByTestId('rail-part-extrude').click();
        await expect(page.getByTestId('extrude-panel')).toBeVisible();
        await expect(page.getByTestId('extrude-apply')).toBeEnabled({ timeout: 60_000 });
        await page.getByTestId('extrude-apply').click();
        await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
        await expect
          .poll(
            async () => {
              const shape = (await harness.readHarnessState()).model?.shapes.at(-1);
              return shape?.boundingBoxMm ?? null;
            },
            { timeout: 60_000 },
          )
          .not.toBeNull();
        const box = (await harness.readHarnessState()).model?.shapes.at(-1)?.boundingBoxMm;
        if (!box) throw new Error('no extrude solid');
        const midX = (box.min.x + box.max.x) / 2;
        const midY = (box.min.y + box.max.y) / 2;
        expect(midX).toBeCloseTo(center?.x ?? 0, 0);
        expect(midY).toBeCloseTo(center?.y ?? 0, 0);
        expect(box.max.z - box.min.z).toBeGreaterThan(1);
      }
    } finally {
      await driver.dispose();
    }
  });
});
