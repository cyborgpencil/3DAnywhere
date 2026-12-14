import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { ProjectDocument, SketchNode } from '@3da/core';
import { createHarnessClient, createInputDriver, enterNumericValue, gotoApp } from '../drivers';

const RAIL = 'rail-align';

function circleCenter(doc: ProjectDocument): { x: number; y: number; diameter: number } | null {
  const sketch = Object.values(doc.nodes).find(
    (node): node is SketchNode => node.kind === 'sketch' && node.space !== '3d',
  );
  if (!sketch) return null;
  const circle = Object.values(sketch.entities).find((entity) => entity.kind === 'circle');
  if (circle?.kind !== 'circle') return null;
  const center = sketch.entities[circle.centerPointId];
  if (center?.kind !== 'point') return null;
  return { x: center.xMm, y: center.yMm, diameter: circle.diameterMm };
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
});
