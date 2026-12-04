import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument, SplitFeature } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  type HarnessClient,
  type InputDriver,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

function splitRows(doc: ProjectDocument): SplitFeature[] {
  const comp = doc.nodes[doc.activeComponentId];
  const features = comp?.kind === 'component' ? comp.features : [];
  return features.filter((f): f is SplitFeature => f.kind === 'split');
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
        return Math.abs(sum - totalVol) < 2;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
}

async function openSplit(page: Page, driver: InputDriver): Promise<void> {
  if (driver.kind === 'mouse') {
    await page.keyboard.press('x');
  } else {
    await page.getByTestId('rail-part-split').click();
  }
  await expect(page.getByTestId('split-panel')).toBeVisible();
}

// The Extrude panel may stay open after apply (panel behaviour); close it with the Close button then.
async function applyExtrudeAndClose(page: Page): Promise<void> {
  const panel = page.getByTestId('extrude-panel');
  await page.getByTestId('extrude-apply').click();
  await expect
    .poll(
      async () =>
        (await panel.count()) === 0 || (await panel.getAttribute('data-applied')) === 'true',
    )
    .toBe(true);
  if ((await panel.count()) > 0) await page.getByTestId('extrude-cancel').click();
  await expect(panel).toHaveCount(0);
}

test.describe('split body journey', () => {
  test('splits an extruded box by YZ + offset into two bodies in Outliner and undoes cleanly', async ({
    page,
  }, testInfo) => {
    test.setTimeout(600_000);
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      // Extrude a 30 x 20 x 10 mm box (6000 mm^3).
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 120, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-tool-sketch.rect').click();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await applyExtrudeAndClose(page);
      await expectShapeCountAndSum(harness, 1, 6000);

      // Open Split via X (desktop) or left rail button (touch/pen); default YZ + 0 misses the box.
      await openSplit(page, driver);
      await expect(page.getByTestId('split-result')).toContainText('plane does not cross the body');
      await expect(page.getByTestId('split-apply')).toBeDisabled();

      // Set offset to 10 mm and apply.
      await page.getByTestId('split-offset').click();
      if (driver.kind === 'mouse') {
        await expect(page.getByTestId('split-offset-input')).toBeFocused();
        await enterNumericValue(page, 'mouse', '10', 'apply');
      } else {
        await enterNumericValue(page, driver.kind, '10', 'done');
        await page.getByTestId('split-apply').click();
      }
      await expect(page.getByTestId('split-panel')).toHaveCount(0);
      await expect(page.getByTestId('status-pill')).toContainText('Split applied');

      // Two shapes (.A = 4000, .B = 2000) and one Split 1 feature row.
      await expectShapeCountAndSum(harness, 2, 6000);
      const docAfterSplit = await harness.readDocument();
      const rows = splitRows(docAfterSplit);
      expect(rows).toHaveLength(1);
      const splitId = rows[0]?.id ?? '';
      const modelAfter = (await harness.readHarnessState()).model;
      expect(modelAfter?.shapes.map((s) => s.featureId)).toEqual([`${splitId}.A`, `${splitId}.B`]);

      // Outliner lists both split bodies.
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      await expect(page.getByTestId('outliner-list').locator('[data-kind="body"]')).toHaveCount(2);

      // One undo restores the single body in the Outliner and the 6000 mm^3 solid.
      await page.getByTestId('rail-undo').click();
      expect(splitRows(await harness.readDocument())).toHaveLength(0);
      await expectShapeCountAndSum(harness, 1, 6000);
      await expect(page.getByTestId('outliner-list').locator('[data-kind="body"]')).toHaveCount(1);
    } finally {
      await driver.dispose();
    }
  });
});
