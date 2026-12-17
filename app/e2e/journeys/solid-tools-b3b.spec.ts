import { expect, test, type Page } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  type HarnessClient,
  type InputDriver,
  gotoApp,
} from '../drivers';
import { pickSelectMode } from '../drivers/selectOptions';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function expectShapeCountAndSum(
  harness: HarnessClient,
  count: number,
  minVol: number,
  maxVol: number,
): Promise<number> {
  let sum = 0;
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status !== 'ok' || model.shapes.length !== count) return false;
        sum = model.shapes.reduce((acc, s) => acc + s.volumeMm3, 0);
        return sum >= minVol && sum <= maxVol;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  return sum;
}

async function seedBox20(page: Page, driver: InputDriver, harness: HarnessClient): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -40, dy: 40 });
  await driver.tap({ dx: 40, dy: -40 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-apply')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0, { timeout: 60_000 });
  await expectShapeCountAndSum(harness, 1, 3990, 4010);
}

test.use({ actionTimeout: 12_000 });

test.describe('Batch 3B solid tools & direct edit journey', () => {
  test('Shell, Draft, Circular pattern, Mirror body, Loft, Direct Edit Push/Pull and Re-pick face on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(150_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);
      await seedBox20(page, driver, harness);

      // 1. Shell via Part left rail: hollows 4000 mm3 box, Undo restores 4000 mm3.
      await page.getByTestId('rail-part-shell').click();
      await expect(page.getByTestId('shell-panel')).toBeVisible();
      await page.getByTestId('shell-thickness').fill('2');
      await page.screenshot({ path: testInfo.outputPath('b3b-shell-desktop.png') });
      await page.getByTestId('shell-apply').click();
      await expect(page.getByTestId('shell-panel')).toHaveCount(0);
      await expectShapeCountAndSum(harness, 1, 1000, 3500);
      await page.keyboard.press('Control+z');
      await expectShapeCountAndSum(harness, 1, 3990, 4010);

      // 2. Draft via More flyout -> applies tapered side walls, Undo restores 4000 mm3.
      await page.getByTestId('rail-part-more').click();
      await expect(page.getByTestId('part-more-flyout')).toBeVisible();
      await page.getByTestId('part-more-draft').click();
      await expect(page.getByTestId('draft-panel')).toBeVisible();
      await page.getByTestId('draft-angle').fill('5');
      await page.getByTestId('draft-apply').click();
      await expect(page.getByTestId('draft-panel')).toHaveCount(0);
      await expectShapeCountAndSum(harness, 1, 3500, 4500);
      await page.keyboard.press('Control+z');
      await expectShapeCountAndSum(harness, 1, 3990, 4010);

      // 3. Circular pattern via More flyout (3 new bodies) -> Undo restores 1 body.
      await page.getByTestId('rail-part-more').click();
      await page.getByTestId('part-more-circular-pattern').click();
      await expect(page.getByTestId('circ-pattern-panel')).toBeVisible();
      await page.getByTestId('circ-count').fill('3');
      await page.getByTestId('circ-apply').click();
      await expect(page.getByTestId('circ-pattern-panel')).toHaveCount(0);
      await expectShapeCountAndSum(harness, 3, 11900, 12100);
      await page.keyboard.press('Control+z');
      await expectShapeCountAndSum(harness, 1, 3990, 4010);

      // 4. Mirror body via Command Search (new body across YZ) -> 2 bodies -> Undo restores 1.
      await page.keyboard.press('Control+k');
      await page.getByTestId('command-search-input').fill('Mirror body');
      await page.getByTestId('command-search-item-tool.mirrorBody').click();
      await expect(page.getByTestId('mirror-body-panel')).toBeVisible();
      await page.getByTestId('mirror-body-apply').click();
      await expect(page.getByTestId('mirror-body-panel')).toHaveCount(0);
      await expectShapeCountAndSum(harness, 2, 7980, 8020);
      await page.keyboard.press('Control+z');
      await expectShapeCountAndSum(harness, 1, 3990, 4010);

      // 5. Direct Edit Push / Pull on top face (+10 mm -> ~8000 mm3), Undo/Redo.
      const box = await page.getByTestId('world-view-canvas').boundingBox();
      if (!box) throw new Error('world-view-canvas missing boundingBox');
      await pickSelectMode(page, 'face');
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 - 25);
      await page.getByTestId('rail-part-more').click();
      await page.getByTestId('part-more-direct-edit').click();
      await expect(page.getByTestId('direct-edit-panel')).toBeVisible();
      await page.getByTestId('de-distance').fill('10');
      await page.screenshot({ path: testInfo.outputPath('b3b-direct-edit-desktop.png') });
      await page.getByTestId('de-apply').click();
      await expect(page.getByTestId('direct-edit-panel')).toHaveCount(0);
      await expectShapeCountAndSum(harness, 1, 7950, 8050);
      await page.keyboard.press('Control+z');
      await expectShapeCountAndSum(harness, 1, 3990, 4010);
      await page.keyboard.press('Control+Shift+z');
      await expectShapeCountAndSum(harness, 1, 7950, 8050);

      // 6. Loft across two closed sketches -> creates a second loft solid body.
      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-add-plane').click();
      await page.getByTestId('add-plane-offset-input').fill('20');
      await page.getByTestId('add-plane-apply').click();
      await page.getByTestId('bottom-tab-add').click();
      await page.locator('[data-testid^="new-sketch-plane-node-"]', { hasText: 'Plane 1' }).click();
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -20, dy: 20 });
      await driver.tap({ dx: 20, dy: -20 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-more').click();
      await page.getByTestId('part-more-loft').click();
      await expect(page.getByTestId('loft-panel')).toBeVisible();
      await page.getByTestId('loft-apply').click();
      await expect(page.getByTestId('loft-panel')).toHaveCount(0);
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(2);

      // 7. Broken-ref Direct Edit recovery (`Re-pick face` button in Timeline when upstream suppressed).
      const docNow = await harness.readDocument();
      const comp = docNow.nodes[docNow.activeComponentId];
      const featuresNow = comp?.kind === 'component' ? comp.features : [];
      const extrudeFeat = featuresNow.find((f) => f.kind === 'extrude');
      const deFeat = featuresNow.find((f) => f.kind === 'direct-edit');
      if (extrudeFeat && deFeat) {
        await page.getByTestId('rail-features').click();
        await page.getByTestId(`timeline-suppress-${extrudeFeat.id}`).click();
        const repickBtn = page.getByTestId(`timeline-repick-${deFeat.id}`);
        await expect(repickBtn).toBeVisible({ timeout: 60_000 });
        await repickBtn.click();
        await expect(page.getByTestId('de-broken-banner')).toBeVisible();
        await page.getByTestId('de-cancel').click();
        await page.getByTestId('rail-features').click();
        await page.getByTestId(`timeline-suppress-${extrudeFeat.id}`).click();
        await expect(page.getByTestId(`timeline-item-${deFeat.id}`)).toHaveAttribute(
          'data-status',
          'ok',
          { timeout: 60_000 },
        );
      }
    } finally {
      await driver.dispose();
    }
  });

  test('Body dropdowns exclude preview meshes while live preview is active with two solids', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(150_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);
      await seedBox20(page, driver, harness);

      // Create a second real body via Mirror body (New body).
      await page.keyboard.press('Control+k');
      await page.getByTestId('command-search-input').fill('Mirror body');
      await page.getByTestId('command-search-item-tool.mirrorBody').click();
      await expect(page.getByTestId('mirror-body-panel')).toBeVisible();
      await page.getByTestId('mirror-body-apply').click();
      await expect(page.getByTestId('mirror-body-panel')).toHaveCount(0);
      await expectShapeCountAndSum(harness, 2, 7980, 8020);

      // Re-open Mirror body (triggers live preview mesh `preview-solid-tool`) and verify dropdown options.
      await page.keyboard.press('Control+k');
      await page.getByTestId('command-search-input').fill('Mirror body');
      await page.getByTestId('command-search-item-tool.mirrorBody').click();
      await expect(page.getByTestId('mirror-body-panel')).toBeVisible();
      await expect
        .poll(
          async () => {
            const opts = await page
              .getByTestId('mirror-body-select')
              .locator('option')
              .allTextContents();
            return opts.filter((t) => !t.includes('preview-'));
          },
          { timeout: 10_000 },
        )
        .toHaveLength(2);
      const mirrorTexts = await page
        .getByTestId('mirror-body-select')
        .locator('option')
        .allTextContents();
      expect(mirrorTexts).toHaveLength(2);
      expect(mirrorTexts.some((t) => t.includes('preview-'))).toBe(false);

      // Applying Mirror body creates a 3rd solid cleanly.
      await page.getByTestId('mirror-body-apply').click();
      await expect(page.getByTestId('mirror-body-panel')).toHaveCount(0);
      await expectShapeCountAndSum(harness, 3, 11900, 12100);

      // Circular pattern dropdown also lists only the 3 real bodies during live preview.
      await page.getByTestId('rail-part-more').click();
      await page.getByTestId('part-more-circular-pattern').click();
      await expect(page.getByTestId('circ-pattern-panel')).toBeVisible();
      await expect(page.getByTestId('circ-body').locator('option')).toHaveCount(3);
      const circTexts = await page.getByTestId('circ-body').locator('option').allTextContents();
      expect(circTexts.some((t) => t.includes('preview-'))).toBe(false);
    } finally {
      await driver.dispose();
    }
  });

  test('Extrude Target body selector joins chosen body and Circular Pattern New bodies create selectable Outliner bodies', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(150_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      // Build Body 1 (offset 20x20 box at +x so Z circular pattern copies are disjoint), then Mirror -> Body 2.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 20, dy: 20 });
      await driver.tap({ dx: 60, dy: -20 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-apply')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0, { timeout: 60_000 });
      await expectShapeCountAndSum(harness, 1, 900, 1100);

      await page.keyboard.press('Control+k');
      await page.getByTestId('command-search-input').fill('Mirror body');
      await page.getByTestId('command-search-item-tool.mirrorBody').click();
      await expect(page.getByTestId('mirror-body-panel')).toBeVisible();
      await page.getByTestId('mirror-body-apply').click();
      await expect(page.getByTestId('mirror-body-panel')).toHaveCount(0);
      await expectShapeCountAndSum(harness, 2, 1800, 2200);

      // Sketch a small boss on XY overlapping Body 1: Extrude Join shows Target selector with 2 bodies.
      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 30, dy: 10 });
      await driver.tap({ dx: 50, dy: -10 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await page.getByTestId('extrude-op-add').click();
      const targetSelect = page.getByTestId('extrude-target-body');
      await expect(targetSelect).toBeVisible();
      await expect(targetSelect.locator('option')).toHaveCount(2);
      const firstOptVal = await targetSelect.locator('option').first().getAttribute('value');
      if (!firstOptVal) throw new Error('missing first target option');
      await targetSelect.selectOption(firstOptVal);
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0, { timeout: 60_000 });
      await expect
        .poll(async () => {
          const doc = await harness.readDocument();
          const comp = doc.nodes[doc.activeComponentId];
          const extrudes =
            comp?.kind === 'component'
              ? comp.features.filter((f) => f.kind === 'extrude' && f.operation === 'join')
              : [];
          return extrudes[0]?.kind === 'extrude' ? (extrudes[0].targetBodyIds ?? []) : [];
        })
        .toEqual([firstOptVal]);

      // Circular Pattern Join on non-touching offset body rolls back with a do-not-touch error.
      await page.getByTestId('rail-part-more').click();
      await page.getByTestId('part-more-circular-pattern').click();
      await expect(page.getByTestId('circ-pattern-panel')).toBeVisible();
      await page.getByTestId('circ-count').fill('4');
      await page.getByTestId('circ-res-join').click();
      await page.getByTestId('circ-apply').click();
      await expect(page.getByTestId('circ-pattern-panel')).toHaveCount(0);
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.error ?? '', {
          timeout: 60_000,
        })
        .toMatch(/do not touch/i);
      await page.keyboard.press('Control+z');
      await expectShapeCountAndSum(harness, 2, 1800, 2600);

      // Circular Pattern New bodies (count 4) -> creates 3 Outliner BodyNodes (Circular Pattern 1 · 1..3), selectable for Boolean Union.
      await page.getByTestId('rail-part-more').click();
      await page.getByTestId('part-more-circular-pattern').click();
      await expect(page.getByTestId('circ-pattern-panel')).toBeVisible();
      await page.getByTestId('circ-count').fill('4');
      await page.getByTestId('circ-res-new').click();
      await page.getByTestId('circ-apply').click();
      await expect(page.getByTestId('circ-pattern-panel')).toHaveCount(0);
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(5);
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      const cp1Row = page.locator('[data-testid^="outliner-name-"]', {
        hasText: 'Circular Pattern 1 · 1',
      });
      const cp2Row = page.locator('[data-testid^="outliner-name-"]', {
        hasText: 'Circular Pattern 1 · 2',
      });
      await expect(cp1Row).toBeVisible();
      await expect(cp2Row).toBeVisible();

      // Selecting Circular Pattern instances from Outliner populates Boolean Union target & tool cleanly.
      await page.getByTestId('rail-part-boolean').click();
      await expect(page.getByTestId('boolean-panel')).toBeVisible();
      if (!(await page.getByTestId('outliner-panel').isVisible())) {
        await page.getByTestId('rail-pull-right').click();
        await expect(page.getByTestId('outliner-panel')).toBeVisible();
      }
      await cp1Row.click();
      await cp2Row.click();
      await expect(page.getByTestId('boolean-apply')).toBeEnabled();
      await page.getByTestId('boolean-cancel').click();
    } finally {
      await driver.dispose();
    }
  });
});
