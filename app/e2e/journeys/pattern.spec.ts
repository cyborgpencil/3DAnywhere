import { expect, test, type Page } from '@playwright/test';
import type { LinearPatternFeature, ProjectDocument } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  type HarnessClient,
  type InputDriver,
  gotoApp,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

function patternRows(doc: ProjectDocument): LinearPatternFeature[] {
  const comp = doc.nodes[doc.activeComponentId];
  const features = comp?.kind === 'component' ? comp.features : [];
  return features.filter((f): f is LinearPatternFeature => f.kind === 'linear-pattern');
}

async function expectShapeCountAndSum(
  harness: HarnessClient,
  count: number,
  totalVol: number,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status !== 'ok' || model.shapes.length !== count) return false;
        const sum = model.shapes.reduce((acc, s) => acc + s.volumeMm3, 0);
        return Math.abs(sum - totalVol) < 5;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
}

async function seedTenMmBox(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -20, dy: 20 });
  await driver.tap({ dx: 20, dy: -20 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-apply')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0, { timeout: 60_000 });
  await expectShapeCountAndSum(harness, 1, 1000);
}

test.describe('linear pattern journey', () => {
  test('previews, applies Join, edits overlapping fuse, undoes/redoes, and creates New bodies on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(600_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);
      await seedTenMmBox(page, driver, harness);

      const canvas = page.getByTestId('world-view-canvas');

      // Open via Command search; verify defaults and turquoise live preview; capture screenshot; Esc cancels.
      await page.keyboard.press('Control+k');
      await expect(page.getByTestId('command-search')).toBeVisible();
      await page.getByTestId('command-search-input').fill('Linear pattern');
      await page.getByTestId('command-search-item-tool.pattern').click();
      await expect(page.getByTestId('pattern-panel')).toBeVisible();
      await expect(page.getByTestId('pattern-count')).toContainText('4');
      await expect(page.getByTestId('pattern-distance')).toContainText('20');
      await expect(page.getByTestId('pattern-result-join')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('pattern-apply')).toBeEnabled({ timeout: 60_000 });
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
      await page.screenshot({ path: testInfo.outputPath('sp3-linear-pattern-desktop.png') });

      await page.keyboard.press('Escape');
      await expect(page.getByTestId('pattern-panel')).toHaveCount(0);
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
      expect(patternRows(await harness.readDocument())).toHaveLength(0);
      await expectShapeCountAndSum(harness, 1, 1000);

      // Apply default Join (4 x 20 mm along +X): 1 solid of 4000 mm^3.
      await page.getByTestId('rail-part-pattern').click();
      await expect(page.getByTestId('pattern-apply')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('pattern-apply').click();
      await expect(page.getByTestId('pattern-panel')).toHaveCount(0, { timeout: 60_000 });
      await expect(page.getByTestId('status-pill')).toContainText('Linear pattern applied');
      await expectShapeCountAndSum(harness, 1, 4000);

      const rowsAfterJoin = patternRows(await harness.readDocument());
      expect(rowsAfterJoin).toHaveLength(1);
      const patternId = rowsAfterJoin[0]?.id ?? '';
      expect(patternId).not.toBe('');

      // Re-edit from timeline: set Spacing = 5 mm (overlapping fuse -> 25 x 10 x 10 = 2500 mm^3).
      if (!(await page.getByTestId('timeline-strip').isVisible())) {
        await page.getByTestId('rail-features').click();
      }
      await page.getByTestId(`timeline-item-${patternId}`).dblclick();
      await expect(page.getByTestId('pattern-panel')).toBeVisible();
      await expect(page.getByTestId('pattern-result-join')).toBeDisabled();
      await page.getByTestId('pattern-distance').click();
      await expect(page.getByTestId('pattern-distance-input')).toBeFocused();
      await enterNumericValue(page, 'mouse', '5', 'done');
      await expect(page.getByTestId('pattern-apply')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('pattern-apply').click();
      await expect(page.getByTestId('pattern-panel')).toHaveCount(0, { timeout: 60_000 });
      await expectShapeCountAndSum(harness, 1, 2500);

      // Undo / Redo across the edited spacing, then Undo back to Extrude 1 only.
      await page.getByTestId('rail-undo').click();
      await expectShapeCountAndSum(harness, 1, 4000);
      await page.getByTestId('rail-redo').click();
      await expectShapeCountAndSum(harness, 1, 2500);
      await page.getByTestId('rail-undo').click();
      await page.getByTestId('rail-undo').click();
      expect(patternRows(await harness.readDocument())).toHaveLength(0);
      await expectShapeCountAndSum(harness, 1, 1000);

      // New bodies mode: Count 3, Total 40 mm, -Y direction -> 3 bodies in Outliner, 3000 mm^3 total.
      await page.getByTestId('rail-part-pattern').click();
      await expect(page.getByTestId('pattern-panel')).toBeVisible();
      await page.getByTestId('pattern-result-new-bodies').click();
      await page.getByTestId('pattern-axis-y').click();
      await page.getByTestId('pattern-flip').click();
      await page.getByTestId('pattern-distance-mode-total').click();
      await page.getByTestId('pattern-count').click();
      await expect(page.getByTestId('pattern-count-input')).toBeFocused();
      await enterNumericValue(page, 'mouse', '3', 'done');
      await page.getByTestId('pattern-distance').click();
      await expect(page.getByTestId('pattern-distance-input')).toBeFocused();
      await enterNumericValue(page, 'mouse', '40', 'done');
      await expect(page.getByTestId('pattern-apply')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('pattern-apply').click();
      await expect(page.getByTestId('pattern-panel')).toHaveCount(0, { timeout: 60_000 });
      await expectShapeCountAndSum(harness, 3, 3000);

      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      await expect(page.getByTestId('outliner-list').locator('[data-kind="body"]')).toHaveCount(3);

      // 1-step Undo returns to the single source body.
      await page.getByTestId('rail-undo').click();
      await expectShapeCountAndSum(harness, 1, 1000);
      if (!(await page.getByTestId('outliner-panel').isVisible())) {
        await page.getByTestId('rail-pull-right').click();
      }
      await expect(page.getByTestId('outliner-list').locator('[data-kind="body"]')).toHaveCount(1);
    } finally {
      await driver.dispose();
    }
  });
});
