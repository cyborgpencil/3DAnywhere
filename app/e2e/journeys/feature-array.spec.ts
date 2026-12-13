import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { HoleFeature, LinearPatternFeature, ProjectDocument } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  gotoApp,
  type HarnessClient,
  type InputDriver,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function expectShapeCountAndVolBetween(
  harness: HarnessClient,
  count: number,
  minVol: number,
  maxVol: number,
): Promise<number> {
  let measured = 0;
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status !== 'ok' || model.shapes.length !== count) return false;
        measured = model.shapes.reduce((acc, s) => acc + s.volumeMm3, 0);
        return measured >= minVol && measured <= maxVol;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  return measured;
}

function findFeature<K extends HoleFeature | LinearPatternFeature>(
  doc: ProjectDocument,
  kind: K['kind'],
): K | undefined {
  const comp = doc.nodes[doc.activeComponentId];
  const features = comp?.kind === 'component' ? comp.features : [];
  return features.find((f): f is K => f.kind === kind);
}

async function seedPlateWithHole(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
  mode: 'mouse' | 'touch',
): Promise<{ readonly holeId: string; readonly plateVol: number; readonly oneHoleDrop: number }> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -80, dy: 60 });
  await driver.tap({ dx: 80, dy: -60 });
  await page.getByTestId('tool-popup-apply').click();

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-apply')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0, { timeout: 60_000 });
  await expectShapeCountAndVolBetween(harness, 1, 11_990, 12_010);

  await page.getByTestId('rail-part-hole').click();
  await expect(page.getByTestId('hole-panel')).toBeVisible();
  await page.getByTestId('hole-diameter').click();
  await expect(page.getByTestId('hole-diameter-input')).toBeFocused();
  await enterNumericValue(page, mode, '4', 'done');

  const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
  if (!canvasBox) throw new Error('world-view-canvas missing boundingBox');
  const px = canvasBox.x + canvasBox.width / 2 - 14;
  const py = canvasBox.y + canvasBox.height / 2 - 28;
  await page.mouse.move(px, py);
  if (mode === 'mouse') {
    await expect(page.getByTestId('hole-hover-readout')).toBeVisible();
  }
  await page.mouse.click(px, py);
  await expect(page.getByTestId('hole-point-chip-0')).toBeVisible();
  await expect(page.getByTestId('hole-apply')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('hole-apply').click();
  await expect(page.getByTestId('hole-panel')).toHaveCount(0, { timeout: 60_000 });

  const oneHoleDrop = Math.PI * 2 * 2 * 10;
  await expectShapeCountAndVolBetween(
    harness,
    1,
    12_000 - oneHoleDrop - 15,
    12_000 - oneHoleDrop + 15,
  );
  const hole = findFeature<HoleFeature>(await harness.readDocument(), 'hole');
  if (!hole) throw new Error('Hole feature missing after seed');
  return { holeId: hole.id, plateVol: 12_000, oneHoleDrop };
}

async function openFeatureForEdit(page: Page, featureId: string): Promise<void> {
  if (!(await page.getByTestId('timeline-strip').isVisible())) {
    await page.getByTestId('rail-features').click();
  }
  await page.getByTestId(`timeline-item-${featureId}`).dblclick();
}

async function runDesktopLinearGridCircularSteps(
  page: Page,
  harness: HarnessClient,
  testInfo: TestInfo,
  holeId: string,
  plateVol: number,
  oneHoleDrop: number,
): Promise<void> {
  if (!(await page.getByTestId('timeline-strip').isVisible())) {
    await page.getByTestId('rail-features').click();
  }
  await page.getByTestId(`timeline-item-${holeId}`).locator('button').first().click();
  await expect(page.getByTestId(`timeline-item-${holeId}`)).toHaveClass(/timeline-item--selected/);
  await page.getByTestId('rail-array').click();
  await expect(page.getByTestId('pattern-panel')).toBeVisible();
  await expect(page.getByTestId('pattern-target-features')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId(`pattern-feat-${holeId}`)).toHaveAttribute('aria-pressed', 'true');

  await page.getByTestId('pattern-count').click();
  await enterNumericValue(page, 'mouse', '3', 'done');
  await page.getByTestId('pattern-distance').click();
  await enterNumericValue(page, 'mouse', '8', 'done');
  await expect(page.getByTestId('pattern-apply')).toBeEnabled({ timeout: 60_000 });
  await page.screenshot({ path: testInfo.outputPath('app-01-linear-holes-desktop.png') });
  await page.getByTestId('pattern-apply').click();
  await expect(page.getByTestId('pattern-panel')).toHaveCount(0, { timeout: 60_000 });
  await expectShapeCountAndVolBetween(
    harness,
    1,
    plateVol - 3 * oneHoleDrop - 20,
    plateVol - 3 * oneHoleDrop + 20,
  );

  const pat = findFeature<LinearPatternFeature>(await harness.readDocument(), 'linear-pattern');
  expect(pat?.targetKind).toBe('features');
  expect(pat?.arrangement ?? 'linear').toBe('linear');
  const patId = pat?.id ?? '';

  await openFeatureForEdit(page, patId);
  await expect(page.getByTestId('pattern-panel')).toBeVisible();
  await page.getByTestId('pattern-arr-grid').click();
  await page.getByTestId('pattern-count').click();
  await enterNumericValue(page, 'mouse', '2', 'done');
  await page.getByTestId('pattern-count2').click();
  await enterNumericValue(page, 'mouse', '2', 'done');
  await page.getByTestId('pattern-distance2').click();
  await enterNumericValue(page, 'mouse', '8', 'done');
  await expect(page.getByTestId('pattern-apply')).toBeEnabled({ timeout: 60_000 });
  await page.screenshot({ path: testInfo.outputPath('app-02-grid-holes-desktop.png') });
  await page.getByTestId('pattern-apply').click();
  await expect(page.getByTestId('pattern-panel')).toHaveCount(0, { timeout: 60_000 });
  await expectShapeCountAndVolBetween(
    harness,
    1,
    plateVol - 4 * oneHoleDrop - 20,
    plateVol - 4 * oneHoleDrop + 20,
  );

  await openFeatureForEdit(page, holeId);
  await expect(page.getByTestId('hole-panel')).toBeVisible();
  await page.getByTestId('hole-diameter').click();
  await enterNumericValue(page, 'mouse', '6', 'done');
  await expect(page.getByTestId('hole-apply')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('hole-apply').click();
  await expect(page.getByTestId('hole-panel')).toHaveCount(0, { timeout: 60_000 });
  const hole6Drop = Math.PI * 3 * 3 * 10;
  await expectShapeCountAndVolBetween(
    harness,
    1,
    plateVol - 4 * hole6Drop - 25,
    plateVol - 4 * hole6Drop + 25,
  );

  await openFeatureForEdit(page, patId);
  await expect(page.getByTestId('pattern-panel')).toBeVisible();
  await page.getByTestId('pattern-arr-circular').click();
  await page.getByTestId('pattern-count').click();
  await enterNumericValue(page, 'mouse', '4', 'done');
  await expect(page.getByTestId('pattern-apply')).toBeEnabled({ timeout: 60_000 });
  await page.screenshot({ path: testInfo.outputPath('app-03-circular-holes-desktop.png') });
  await page.getByTestId('pattern-apply').click();
  await expect(page.getByTestId('pattern-panel')).toHaveCount(0, { timeout: 60_000 });
  await expectShapeCountAndVolBetween(
    harness,
    1,
    plateVol - 4 * hole6Drop - 25,
    plateVol - 4 * hole6Drop + 25,
  );

  await page.getByTestId('rail-undo').click();
  expect(
    findFeature<LinearPatternFeature>(await harness.readDocument(), 'linear-pattern')?.arrangement,
  ).toBe('grid');
  await page.getByTestId('rail-redo').click();
  expect(
    findFeature<LinearPatternFeature>(await harness.readDocument(), 'linear-pattern')?.arrangement,
  ).toBe('circular');
}

test.describe('feature array / pattern journey', () => {
  test('patterns Hole 1 in Linear, Grid, and Circular modes, regenerates on Hole edit, undoes/redoes on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(600_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    const { holeId, plateVol, oneHoleDrop } = await seedPlateWithHole(
      page,
      driver,
      harness,
      'mouse',
    );
    await runDesktopLinearGridCircularSteps(page, harness, testInfo, holeId, plateVol, oneHoleDrop);
    expect(errors).toEqual([]);
  });

  test('docks crease-safe with >= 44 px targets and applies Circular Hole Pattern on Zfold8U inner screen', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(540_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    const { holeId, plateVol, oneHoleDrop } = await seedPlateWithHole(
      page,
      driver,
      harness,
      'touch',
    );
    await page.getByTestId('rail-part-pattern').click();
    const panel = page.getByTestId('pattern-panel');
    await expect(panel).toBeVisible();

    const featBtn = page.getByTestId('pattern-target-features');
    if ((await featBtn.getAttribute('aria-pressed')) !== 'true') await featBtn.click();
    const featChip = page.getByTestId(`pattern-feat-${holeId}`);
    if ((await featChip.getAttribute('aria-pressed')) !== 'true') await featChip.click();
    await page.getByTestId('pattern-arr-circular').click();

    await expect(page.getByTestId('pattern-apply')).toBeEnabled({ timeout: 60_000 });
    const panelBox = await panel.boundingBox();
    expect(panelBox).not.toBeNull();
    if (panelBox) expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(376);
    for (const tid of ['pattern-target-features', 'pattern-arr-circular', 'pattern-apply']) {
      const box = await page.getByTestId(tid).boundingBox();
      expect(box).not.toBeNull();
      if (box) expect(box.height).toBeGreaterThanOrEqual(44);
    }

    await page.screenshot({ path: testInfo.outputPath('app-04-inner-screen.png') });
    await page.getByTestId('pattern-apply').click();
    await expect(panel).toHaveCount(0, { timeout: 60_000 });
    await expectShapeCountAndVolBetween(
      harness,
      1,
      plateVol - 4 * oneHoleDrop - 25,
      plateVol - 4 * oneHoleDrop + 25,
    );
    expect(errors).toEqual([]);
  });
});
