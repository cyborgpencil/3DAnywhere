import { expect, type Page } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import type { HarnessClient, InputDriver } from '../../drivers/index.ts';
import type { FrameScenarioContext } from '../registry.ts';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernelReady(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function expectShapeBounds(
  harness: HarnessClient,
  check: (
    shape: NonNullable<
      Awaited<ReturnType<HarnessClient['readHarnessState']>>['model']
    >['shapes'][number],
  ) => boolean,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const shapes = (await harness.readHarnessState()).model?.shapes ?? [];
        return shapes.some(check);
      },
      { timeout: 60_000 },
    )
    .toBe(true);
}

function listSketchIds(doc: ProjectDocument): string[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  return comp.childIds.filter((id) => doc.nodes[id]?.kind === 'sketch');
}

function firstExtrudeFeatureId(doc: ProjectDocument): string {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return '';
  return comp.features.find((f) => f.kind === 'extrude')?.id ?? '';
}

function refWidthMm(
  doc: ProjectDocument,
  sketchId: string,
): { minX: number; maxX: number; width: number } {
  const sk = doc.nodes[sketchId];
  if (sk?.kind !== 'sketch') return { minX: 0, maxX: 0, width: 0 };
  const refPts = Object.values(sk.entities).filter(
    (e): e is Extract<typeof e, { kind: 'point' }> => e.kind === 'point' && e.reference === true,
  );
  const xs = refPts.map((p) => p.xMm);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  return { minX, maxX, width: maxX - minX };
}

function offsetUserLineX(doc: ProjectDocument, sketchId: string): number | null {
  const sk = doc.nodes[sketchId];
  if (sk?.kind !== 'sketch') return null;
  const dim = Object.values(sk.dimensions).find((d) => d.kind === 'distance');
  if (!dim) return null;
  for (const id of dim.entityIds) {
    const ent = sk.entities[id];
    if (ent?.kind === 'line' && ent.reference !== true) {
      const pt = sk.entities[ent.startPointId];
      if (pt?.kind === 'point') return pt.xMm;
    }
  }
  return null;
}

/**
 * Sets up Extrude 1 (60 x 40 x 10 mm) from Sketch 1, creates Sketch 2 on its top face,
 * and drives an interior rectangle's left edge 8.00 mm from the left face reference.
 */
export async function setupOffsetSketchWithDim(
  page: Page,
  harness: HarnessClient,
  driver: InputDriver,
): Promise<{ sketch1Id: string; sketch2Id: string; extrudeFeatureId: string }> {
  await harness.waitForSolverReady();
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();

  // Base 60 x 40 mm rectangle centered on origin (at 4 px/mm: x = -120..+120, y = -80..+80).
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -120, dy: 80 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await waitForKernelReady(page);
  await expect(page.getByTestId('extrude-apply')).toBeEnabled();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expectShapeBounds(harness, (s) => s.boundingBoxMm.max.z >= 9.5);

  // Pick top planar face and press S for Sketch 2 on face.
  const faceFilter = page.getByTestId('select-filter-face');
  if (await faceFilter.isVisible()) await faceFilter.click();
  const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
  if (!canvasBox) throw new Error('world-view-canvas missing boundingBox');
  const cx = canvasBox.x + canvasBox.width / 2;
  const cy = canvasBox.y + canvasBox.height / 2 - 25;
  await page.mouse.click(cx, cy);
  await page.mouse.click(cx, cy, { button: 'right' });
  await expect(page.getByTestId('canvas-ctx-sketch-on-face')).toBeEnabled();
  await page.keyboard.press('Escape');
  await page.keyboard.press('s');

  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
  await expect(page.getByTestId('sketch-reference-chip')).toHaveAttribute('data-status', 'linked');
  const refLines = page.locator(
    '[data-testid="sketch-svg"] g[data-reference="true"][data-entity-kind="line"]',
  );
  await expect(refLines).toHaveCount(4);

  // Draw interior rectangle whose left side sits at x = -20 mm (dx = -80); ref left edge is -30 mm (dx = -120).
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -80, dy: 48 });
  await driver.tap({ dx: 40, dy: -48 });
  await page.getByTestId('tool-popup-apply').click();

  // Dimension left side of rectangle to left reference edge at 8.00 mm.
  await page.getByTestId('rail-tool-dimensions.dimension').click();
  await driver.tap({ dx: -80, dy: 0 });
  await driver.tap({ dx: -120, dy: 0 });
  const popup = page.getByTestId('tool-popup');
  await expect(popup).toContainText('🔒 Ref · left edge');
  await expect(page.getByTestId('popup-input-value')).toBeFocused();
  await page.keyboard.type('8');
  await page.keyboard.press('Enter');

  const dimLabel = page
    .locator('[data-testid^="dim-label-"]:not([data-testid*="-val-"]):not([data-testid*="-lock-"])')
    .first();
  await expect(dimLabel).toContainText('8.00 mm');
  // Dimension stays active after apply by design; return to Select before leaving setup.
  await page.getByTestId('rail-select').click();

  const doc = await harness.readDocument();
  const sketchIds = listSketchIds(doc);
  const sketch1Id = sketchIds[0] ?? '';
  const sketch2Id = doc.activeSketchId ?? sketchIds[1] ?? '';
  const extrudeFeatureId = firstExtrudeFeatureId(doc);
  expect(sketch1Id).not.toBe('');
  expect(sketch2Id).not.toBe('');
  expect(extrudeFeatureId).not.toBe('');
  return { sketch1Id, sketch2Id, extrudeFeatureId };
}

/**
 * Reproduces frame `offset-03-linked-after-change`: widens Sketch 1 from 60 to 70 mm so
 * Extrude 1 rebuilds, Sketch 2 references follow, 8.00 mm holds, and `↻ updated from Extrude 1` appears.
 */
export async function runOffset03Scenario(ctx: FrameScenarioContext): Promise<void> {
  const { page, harness, driver } = ctx;
  const { sketch1Id, sketch2Id } = await setupOffsetSketchWithDim(page, harness, driver);

  // Open Sketch 1 via Outliner and widen its left edge by -10 mm (60 -> 70 mm width).
  await page.getByTestId('rail-pull-right').click();
  await expect(page.getByTestId('outliner-panel')).toBeVisible();
  await page.getByTestId(`outliner-name-${sketch1Id}`).click();
  if (await page.getByTestId('outliner-close').isVisible()) {
    await page.getByTestId('outliner-close').click();
  }
  await expect
    .poll(async () => (await harness.readDocument()).activeSketchId, { timeout: 15_000 })
    .toBe(sketch1Id);

  // Select Sketch 1's top-left corner node and drag it -10 mm (-40 px) in X so width becomes 70 mm.
  await driver.tap({ dx: -120, dy: -80 });
  await driver.drag({ dx: -120, dy: -80 }, { dx: -160, dy: -80 }, 10);

  // Wait for Extrude 1 to rebuild to 70 mm width (which triggers useSyncFaceReferences for Sketch 2).
  await expectShapeBounds(harness, (s) => s.boundingBoxMm.max.x - s.boundingBoxMm.min.x >= 69.5);

  // Switch back to Sketch 2 while the 4s `↻ updated from Extrude 1` chip notice is live.
  await page.getByTestId('rail-pull-right').click();
  await expect(page.getByTestId('outliner-panel')).toBeVisible();
  await page.getByTestId(`outliner-name-${sketch2Id}`).click();
  if (await page.getByTestId('outliner-close').isVisible()) {
    await page.getByTestId('outliner-close').click();
  }

  await expect(page.getByTestId('sketch-reference-chip')).toContainText(
    'Reference · Extrude 1 · top face · linked',
  );
  await expect(page.getByTestId('sketch-reference-updated-chip')).toContainText(
    '↻ updated from Extrude 1',
  );

  await expect
    .poll(async () => {
      const doc = await harness.readDocument();
      const bounds = refWidthMm(doc, sketch2Id);
      const lineX = offsetUserLineX(doc, sketch2Id);
      return {
        widthOk: Math.abs(bounds.width - 70) < 0.2,
        offsetOk: lineX !== null && Math.abs(lineX - (bounds.minX + 8)) < 0.2,
      };
    })
    .toEqual({ widthOk: true, offsetOk: true });
}

/**
 * Reproduces frame `offset-04-fixed-copy-warning`: suppresses Extrude 1 while Sketch 2
 * is open, verifying amber fixed-copy references and the `⚠ Fixed copy` warning chip.
 */
export async function runOffset04Scenario(ctx: FrameScenarioContext): Promise<void> {
  const { page, harness, driver } = ctx;
  const { sketch2Id, extrudeFeatureId } = await setupOffsetSketchWithDim(page, harness, driver);

  // Suppress Extrude 1 in Features timeline, then close the Features drawer.
  await page.getByTestId('rail-pull-left').click();
  await expect(page.getByTestId('timeline-strip')).toBeVisible();
  await page.getByTestId(`timeline-suppress-${extrudeFeatureId}`).click();
  await page.getByTestId('features-close').click();

  const chip = page.getByTestId('sketch-reference-chip');
  await expect(chip).toHaveAttribute('data-status', 'fixed-copy');
  await expect(chip).toContainText('⚠ Fixed copy · face not found · not linked');

  const amberLines = page.locator(
    '[data-testid="sketch-svg"] g[data-reference="true"][data-entity-kind="line"][data-reference-status="fixed-copy"]',
  );
  await expect(amberLines).toHaveCount(4);

  const doc = await harness.readDocument();
  const lineX = offsetUserLineX(doc, sketch2Id);
  const bounds = refWidthMm(doc, sketch2Id);
  expect(Math.abs(bounds.width - 60)).toBeLessThan(0.2);
  expect(lineX).not.toBeNull();
  if (lineX !== null) {
    expect(Math.abs(lineX - (bounds.minX + 8))).toBeLessThan(0.2);
  }
}
