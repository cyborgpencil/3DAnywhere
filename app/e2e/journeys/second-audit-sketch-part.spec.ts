import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { Feature, ProjectDocument } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  gotoApp,
  type HarnessClient,
  type InputDriver,
} from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

const KERNEL_WAIT_MS = 480_000;

test.use({ actionTimeout: 15_000 });

async function maybeShot(page: Page, name: string): Promise<void> {
  const shotDir = process.env['SECOND_AUDIT_SHOT_DIR'];
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: path.join(shotDir, name) });
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function openOutliner(page: Page): Promise<void> {
  if (!(await page.getByTestId('outliner-panel').isVisible())) {
    const tab = page.getByRole('button', { name: 'Outliner panel' });
    if (await tab.isVisible()) {
      await tab.click();
    } else {
      await page.getByTestId('rail-pull-right').click();
    }
  }
  await expect(page.getByTestId('outliner-panel')).toBeVisible();
}

function findFeature<T extends Feature>(doc: ProjectDocument, kind: T['kind']): T | undefined {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return undefined;
  return comp.features.find((f): f is T => f.kind === kind);
}

async function openFeatureForEdit(page: Page, featureId: string): Promise<void> {
  if (!(await page.getByTestId('timeline-strip').isVisible())) {
    await page.getByTestId('rail-features').click();
  }
  const pill = page.getByTestId(`timeline-item-${featureId}`);
  await expect(pill).toBeVisible({ timeout: 30_000 });
  await pill.dblclick();
}

async function expectShapeCountAndVolBetween(
  harness: HarnessClient,
  count: number,
  minVol: number,
  maxVol: number,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status !== 'ok' || model.error !== null) return null;
        if (model.shapes.length !== count) return null;
        const vol = model.shapes.reduce((sum, s) => sum + s.volumeMm3, 0);
        return vol >= minVol && vol <= maxVol ? Math.round(vol) : null;
      },
      { timeout: 60_000 },
    )
    .not.toBeNull();
}

async function toPagePoint(
  page: Page,
  screen: { readonly x: number; readonly y: number },
): Promise<{ readonly x: number; readonly y: number }> {
  const box = await page.getByTestId('world-view-canvas').boundingBox();
  if (!box) throw new Error('world-view-canvas boundingBox missing');
  return { x: box.x + screen.x, y: box.y + screen.y };
}

async function tapPagePoint(
  page: Page,
  kind: 'mouse' | 'touch' | 'pen',
  pt: { readonly x: number; readonly y: number },
): Promise<void> {
  if (kind === 'touch') {
    await page.touchscreen.tap(pt.x, pt.y);
    return;
  }
  await page.mouse.click(pt.x, pt.y);
}

async function generateOrganizerBin(page: Page, harness: HarnessClient): Promise<void> {
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-more').click();
  await page.getByTestId('part-more-param-addon').click();
  await expect(page.getByTestId('param-addon-panel')).toBeVisible();
  await page.getByTestId('param-addon-def-organizer-bin').click();
  await page.getByTestId('param-addon-configure').click();
  await page.getByTestId('param-addon-generate').click();
  await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        return model?.status === 'ok' && model.error === null ? model.shapes.length : null;
      },
      { timeout: 60_000 },
    )
    .toBe(1);
  await settledCamera(() => harness.readHarnessState());
}

async function seedPolygonPlate(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
): Promise<number> {
  await page.getByTestId('rail-shapes').click();
  await page.getByTestId('shapes-polygon').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap({ dx: 0, dy: 0 });
  await page.getByTestId('popup-field-radius').click();
  await enterNumericValue(page, driver.kind, '30', 'done');
  await page.getByTestId('tool-popup-apply').click();
  await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1');

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await page.getByTestId('extrude-distance').click();
  await enterNumericValue(page, driver.kind, '10', 'done');
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
    timeout: 60_000,
  });
  return (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0;
}

test.describe('Second audit: Sketch & Part Mode regression checks', () => {
  test('desktop: polygon glyph passthrough, sketch-on-face ghost, hole+array edit regen, outliner gizmo suspend, and save persistence', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse audit journey.');
    test.setTimeout(540_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      // 1. Rect + constraint glyphs become pass-through when Polygon is active; Undo/Redo works cleanly.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -140, dy: -80 });
      await driver.tap({ dx: 140, dy: 80 });
      await page.getByTestId('tool-popup-apply').click();
      await expect(page.locator('[data-testid^="constraint-icon-"]').first()).toBeVisible();

      await page.getByTestId('rail-shapes').click();
      await page.getByTestId('shapes-polygon').click();
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      const firstGlyph = page.locator('[data-testid^="constraint-icon-"]').first();
      expect(await firstGlyph.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');

      await driver.tap({ dx: 0, dy: 0 });
      await page.getByTestId('popup-field-radius').click();
      await enterNumericValue(page, 'mouse', '12', 'done');
      await page.getByTestId('tool-popup-apply').click();
      await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 2');
      await maybeShot(page, 'app-01-sketch-polygon-constraints.png');

      // Undo polygon so base plate extrudes as a single clean solid, then test Redo/Undo.
      await page.getByTestId('rail-undo').click();
      await page.getByTestId('rail-redo').click();
      await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 2');
      await page.getByTestId('rail-undo').click();
      await page.getByTestId('rail-shapes').click();

      // 2. Extrude 10 mm, open Sketch-on-face confirming visible 3D solid ghost, then return to Part.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await page.getByTestId('extrude-distance').click();
      await enterNumericValue(page, 'mouse', '10', 'done');
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0, { timeout: 60_000 });
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
        timeout: 60_000,
      });
      const plateVol = (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0;
      expect(plateVol).toBeGreaterThan(1000);

      // Verify Sketch-on-face keeps 3D solid visible behind the sketch, then exit back cleanly.
      const faceFilter = page.getByTestId('select-mode-face');
      if (await faceFilter.isVisible()) await faceFilter.click();
      const targets = await harness.queryUniversalSnapTargets();
      const topCenter = targets
        .filter((t) => t.kind === 'face-center' && t.screen.visible)
        .sort((a, b) => b.worldMm.z - a.worldMm.z)[0];
      if (!topCenter) throw new Error('Top face center target missing');
      await tapPagePoint(page, 'mouse', await toPagePoint(page, topCenter.screen));
      await page.keyboard.press('s');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1');
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();

      // 3. Place Hole (Ø6) -> Linear Feature Array (3x along X) -> edit Hole (Ø6 -> Ø8) & verify array regens.
      await page.getByTestId('rail-part-hole').click();
      await expect(page.getByTestId('hole-panel')).toBeVisible();
      await driver.tap({ dx: -30, dy: 0 });
      await page.getByTestId('hole-diameter').click();
      await enterNumericValue(page, 'mouse', '6', 'done');
      await expect(page.getByTestId('hole-apply')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('hole-apply').click();
      await expect(page.getByTestId('hole-panel')).toHaveCount(0, { timeout: 60_000 });
      const holeId = findFeature(await harness.readDocument(), 'hole')?.id ?? '';
      expect(holeId).toBeTruthy();

      await page.getByTestId('rail-part-pattern').click();
      await expect(page.getByTestId('pattern-panel')).toBeVisible();
      await page.getByTestId('pattern-target-features').click();
      await page.getByTestId('pattern-arr-linear').click();
      await page.getByTestId('pattern-axis-x').click();
      await page.getByTestId('pattern-count').click();
      await enterNumericValue(page, 'mouse', '3', 'done');
      await page.getByTestId('pattern-distance').click();
      await enterNumericValue(page, 'mouse', '12', 'done');
      await expect(page.getByTestId('pattern-apply')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('pattern-apply').click();
      await expect(page.getByTestId('pattern-panel')).toHaveCount(0, { timeout: 60_000 });

      const hole6Drop = Math.PI * 3 * 3 * 10;
      await expectShapeCountAndVolBetween(
        harness,
        1,
        plateVol - 3 * hole6Drop - 25,
        plateVol - 3 * hole6Drop + 25,
      );
      await maybeShot(page, 'app-02-part-hole-feature-array.png');

      await openFeatureForEdit(page, holeId);
      await expect(page.getByTestId('hole-panel')).toBeVisible();
      await page.getByTestId('hole-diameter').click();
      await enterNumericValue(page, 'mouse', '8', 'done');
      await page.getByTestId('hole-apply').click();
      await expect(page.getByTestId('hole-panel')).toHaveCount(0, { timeout: 60_000 });
      const hole8Drop = Math.PI * 4 * 4 * 10;
      await expectShapeCountAndVolBetween(
        harness,
        1,
        plateVol - 3 * hole8Drop - 25,
        plateVol - 3 * hole8Drop + 25,
      );

      // 4. Open Move gizmo -> hide body in Outliner -> verify gizmo suspends cleanly, then restore & Save.
      await openOutliner(page);
      const bodyNode = Object.values((await harness.readDocument()).nodes).find(
        (n) => n.kind === 'body',
      );
      if (!bodyNode) throw new Error('BodyNode missing in document');
      await page.getByTestId(`outliner-name-${bodyNode.id}`).click();
      await page.getByTestId('rail-move').click();
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await expect(page.getByTestId('move-gizmo-layer')).toBeVisible();
      await openOutliner(page);
      await page.getByTestId(`outliner-vis-${bodyNode.id}`).click();
      await expect(page.getByTestId('move-gizmo-layer')).toHaveCount(0);
      await page.getByTestId(`outliner-vis-${bodyNode.id}`).click();
      await page.getByTestId('move-cancel').click();

      await page.getByTestId('bottom-files').click();
      await page.getByTestId('files-save').click();
      await expect(page.getByTestId('file-save-as-dialog')).toBeVisible();
      await page.getByTestId('file-save-as-input').fill('Audit Plate Round 2');
      await page.getByTestId('file-save-as-apply').click();
      await expect(page.getByTestId('file-save-as-dialog')).toHaveCount(0);
      await expect(page.getByTestId('toast-bar')).toContainText('Saved as Audit Plate Round 2');
      expect(errors).toEqual([]);
    } finally {
      await driver.dispose();
    }
  });

  test('desktop: combines Parametric Organizer Bin with custom-pivot Transform, H regen, and mm/in unit toggle', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse parametric audit.');
    test.setTimeout(360_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await generateOrganizerBin(page, harness);
    const targets = await harness.queryUniversalSnapTargets();
    const centerSnap = targets.find((t) => t.kind === 'part-center' && t.screen.visible);
    if (!centerSnap) throw new Error('Organizer Bin part-center snap missing');
    await tapPagePoint(page, 'mouse', await toPagePoint(page, centerSnap.screen));

    await page.getByTestId('rail-move').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();
    await page.getByTestId('transform-origin-pick').click();
    const cornerSnap = targets.find((t) => t.kind === 'edge-midpoint' && t.screen.visible);
    if (cornerSnap) {
      await tapPagePoint(page, 'mouse', await toPagePoint(page, cornerSnap.screen));
    }
    await page.getByTestId('move-x').click();
    await enterNumericValue(page, 'mouse', '15', 'done');
    await page.getByTestId('move-mode-rotate').click();
    await page.getByTestId('move-rz').click();
    await enterNumericValue(page, 'mouse', '30', 'done');
    await page.getByTestId('move-mode-scale').click();
    await page.getByTestId('move-sx').click();
    await enterNumericValue(page, 'mouse', '1.25', 'done');
    await page.getByTestId('move-apply').click();
    await expect(page.getByTestId('move-panel')).toHaveCount(0);

    // Edit Parametric H 35 -> 56 mm -> scaled height must become 70 mm.
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-edit-"]').first().click();
    await page.getByTestId('param-addon-field-H').fill('56');
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);

    await expect
      .poll(
        async () => {
          const s = (await harness.readHarnessState()).model?.shapes[0];
          return s ? Math.round(s.boundingBoxMm.max.z - s.boundingBoxMm.min.z) : null;
        },
        { timeout: 60_000 },
      )
      .toBe(70);

    await page.getByTestId('rail-units-toggle').click();
    await expect(page.getByTestId('rail-units-toggle')).toContainText('in');
    await page.getByTestId('rail-units-toggle').click();
    await expect(page.getByTestId('rail-units-toggle')).toContainText('mm');
    await page.getByTestId('view-cube-fit').click();
    await settledCamera(() => harness.readHarnessState());
    await maybeShot(page, 'app-03-param-bin-array-transform.png');
    expect(errors).toEqual([]);
  });

  test('inner-screen touch: Polygon -> Extrude -> Hole -> Circular Feature Array -> Transform Move+Scale -> units toggle', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch audit.');
    test.setTimeout(540_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      const plateVol = await seedPolygonPlate(page, driver, harness);

      await page.getByTestId('rail-part-hole').click();
      await expect(page.getByTestId('hole-panel')).toBeVisible();
      await driver.tap({ dx: 35, dy: 0 });
      await page.getByTestId('hole-diameter').click();
      await enterNumericValue(page, 'touch', '6', 'done');
      await expect(page.getByTestId('hole-apply')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('hole-apply').click();
      await expect(page.getByTestId('hole-panel')).toHaveCount(0, { timeout: 60_000 });

      await page.getByTestId('rail-part-pattern').click();
      await expect(page.getByTestId('pattern-panel')).toBeVisible();
      for (const tid of ['pattern-target-features', 'pattern-arr-circular', 'pattern-apply']) {
        const b = await page.getByTestId(tid).boundingBox();
        expect(b?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      await page.getByTestId('pattern-target-features').click();
      await page.getByTestId('pattern-arr-circular').click();
      await expect(page.getByTestId('pattern-apply')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('pattern-apply').click();
      await expect(page.getByTestId('pattern-panel')).toHaveCount(0, { timeout: 60_000 });

      const holeDrop = Math.PI * 3 * 3 * 10;
      await expectShapeCountAndVolBetween(
        harness,
        1,
        plateVol - 4 * holeDrop - 25,
        plateVol - 4 * holeDrop + 25,
      );

      // Select solid & apply Move + Uniform Scale, then toggle units.
      const targets = await harness.queryUniversalSnapTargets();
      const centerSnap = targets.find((t) => t.kind === 'part-center' && t.screen.visible);
      if (!centerSnap) throw new Error('Inner-screen part-center missing');
      await tapPagePoint(page, 'touch', await toPagePoint(page, centerSnap.screen));
      await page.getByTestId('rail-move').click();
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await page.getByTestId('move-x').click();
      await enterNumericValue(page, 'touch', '15', 'done');
      await page.getByTestId('move-mode-scale').click();
      await page.getByTestId('move-sx').click();
      await enterNumericValue(page, 'touch', '1.2', 'done');
      await page.getByTestId('move-apply').click();
      await expect(page.getByTestId('move-panel')).toHaveCount(0);

      await page.getByTestId('rail-units-toggle').click();
      await expect(page.getByTestId('rail-units-toggle')).toContainText('in');
      await page.getByTestId('rail-units-toggle').click();
      await maybeShot(page, 'app-04-inner-screen-touch-part-chain.png');
      expect(errors).toEqual([]);
    } finally {
      await driver.dispose();
    }
  });
});
