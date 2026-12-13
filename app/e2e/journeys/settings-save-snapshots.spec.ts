import { expect, test, type Locator, type Page } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import { createHarnessClient, createInputDriver, gotoApp, type InputDriver } from '../drivers';
import { drawCenteredRect, resetSketchScene } from '../frame-check/scenarios/scenarioHelpers';

const FOLD_GAP_PX = 8;

async function assertLeftOfFoldAndTouchSize(
  locator: Locator,
  creaseX: number,
  checkHeight = true,
): Promise<void> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Missing bounding box for Save As / Overwrite dialog control.');
  expect(box.x + box.width).toBeLessThanOrEqual(creaseX - FOLD_GAP_PX);
  if (checkHeight) {
    expect(box.height).toBeGreaterThanOrEqual(43);
  }
}

function activeSketchEntityCount(doc: ProjectDocument): number {
  const sketchId = doc.activeSketchId;
  if (!sketchId) return 0;
  const node = doc.nodes[sketchId];
  return node?.kind === 'sketch' ? Object.keys(node.entities).length : 0;
}

async function drawExtraLine(page: Page, driver: InputDriver, yOffset: number): Promise<void> {
  await page.getByTestId('rail-tool-sketch.line').click();
  await driver.tap({ dx: -90, dy: yOffset });
  await driver.tap({ dx: 90, dy: yOffset });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-select').click();
}

async function assertSettingsHasSaveAndNoSnapshots(page: Page): Promise<void> {
  await page.getByTestId('rail-settings').click();
  const menu = page.getByTestId('settings-menu');
  await expect(menu).toBeVisible();
  await expect(page.getByTestId('settings-save')).toBeVisible();
  await expect(page.getByTestId('settings-save-as')).toBeVisible();
  await expect(menu).not.toContainText('SNAPSHOTS');
  await expect(page.locator('[data-testid^="settings-snapshot-"]')).toHaveCount(0);
}

async function assertFilesShowsSnapshots(page: Page, expectedName: string): Promise<void> {
  await page.getByTestId('bottom-files').click();
  const filesMenu = page.getByTestId('files-menu');
  await expect(filesMenu).toBeVisible();
  await expect(page.getByTestId('files-project-name')).toHaveText(expectedName);
  await expect(filesMenu).toContainText('SNAPSHOTS');
  await expect(page.locator('[data-testid^="files-snapshot-"]').first()).toBeVisible();
  await page.keyboard.press('Escape');
}

async function testSaveAsOverwriteAndReload(args: {
  readonly page: Page;
  readonly driver: InputDriver;
  readonly harness: ReturnType<typeof createHarnessClient>;
  readonly isInner: boolean;
  readonly crease: number;
  readonly alphaCount: number;
}): Promise<void> {
  const { page, driver, harness, isInner, crease, alphaCount } = args;

  await page.getByTestId('rail-settings').click();
  await page.getByTestId('settings-save-as').click();
  const saveAsDialog = page.getByTestId('file-save-as-dialog');
  await expect(saveAsDialog).toBeVisible();
  await expect(page.getByTestId('file-save-as-input')).toHaveValue('Alpha Plate');
  const existingList = page.getByTestId('file-save-as-list');
  await expect(existingList).toContainText('Alpha Plate');

  await page.getByTestId('file-save-as-input').fill('Beta Bracket');
  await page.getByTestId('file-save-as-apply').click();
  await expect(page.getByTestId('toast-bar')).toContainText('Saved as Beta Bracket');

  await drawExtraLine(page, driver, -30);
  const betaCount = activeSketchEntityCount(await harness.readDocument());
  expect(betaCount).toBeGreaterThan(alphaCount);

  await page.getByTestId('rail-settings').click();
  await page.getByTestId('settings-save-as').click();
  await expect(saveAsDialog).toBeVisible();
  const alphaRow = page.locator('[data-testid^="file-save-as-item-"]', { hasText: 'Alpha Plate' });
  await expect(alphaRow).toBeVisible();
  if (isInner) {
    await assertLeftOfFoldAndTouchSize(saveAsDialog, crease, false);
    await assertLeftOfFoldAndTouchSize(page.getByTestId('file-save-as-input'), crease);
    await assertLeftOfFoldAndTouchSize(alphaRow, crease);
    await assertLeftOfFoldAndTouchSize(page.getByTestId('file-save-as-apply'), crease);
    await assertLeftOfFoldAndTouchSize(page.getByTestId('file-save-as-cancel'), crease);
  }

  // Cancel overwrite returns to Save As without modifying Alpha Plate.
  await alphaRow.click();
  const confirmDialog = page.getByTestId('file-save-overwrite-dialog');
  await expect(confirmDialog).toBeVisible();
  await expect(confirmDialog).toContainText('Overwrite "Alpha Plate"?');
  if (isInner) {
    await assertLeftOfFoldAndTouchSize(confirmDialog, crease, false);
    await assertLeftOfFoldAndTouchSize(page.getByTestId('file-save-overwrite-confirm'), crease);
    await assertLeftOfFoldAndTouchSize(
      page.getByTestId('file-save-overwrite-dialog-cancel'),
      crease,
    );
  }
  await page.getByTestId('file-save-overwrite-dialog-cancel').click();
  await expect(confirmDialog).toHaveCount(0);
  await expect(saveAsDialog).toBeVisible();

  // Confirm overwrite saves Beta Bracket's geometry over Alpha Plate and persists across reload.
  await alphaRow.click();
  await page.getByTestId('file-save-overwrite-confirm').click();
  await expect(confirmDialog).toHaveCount(0);
  await expect(saveAsDialog).toHaveCount(0);
  await expect(page.getByTestId('toast-bar')).toContainText('Saved over Alpha Plate');

  await gotoApp(page);
  await expect.poll(async () => (await harness.readHarnessState()).launch.status).toBe('ready');
  await expect(page.getByTestId('bottom-files')).toContainText('Alpha Plate');
  await page.getByTestId('bottom-files').click();
  await expect(page.getByTestId('files-project-name')).toHaveText('Alpha Plate');
  await page.keyboard.press('Escape');
  expect(activeSketchEntityCount(await harness.readDocument())).toBe(betaCount);
}

test.describe('Settings Save / Save As overwrite & Snapshots in Files (set-01, set-04..06)', () => {
  test('Save prompts when untitled, saves directly once named, Save As overwrites with confirmation, and Snapshots stay on Files only', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Touch covers the inner screen.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await resetSketchScene(harness);
    await drawCenteredRect(page, driver);

    // 1. Settings shows Save + Save As and NO Snapshots.
    await assertSettingsHasSaveAndNoSnapshots(page);

    // 2. Save on untitled project opens name prompt -> saves as "Alpha Plate".
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('file-save-as-dialog')).toBeVisible();
    await page.getByTestId('file-save-as-input').fill('Alpha Plate');
    await page.getByTestId('file-save-as-apply').click();
    await expect(page.getByTestId('file-save-as-dialog')).toHaveCount(0);
    await expect(page.getByTestId('toast-bar')).toContainText('Saved as Alpha Plate');

    // 3. Edit and click Save directly -> saves silently ("Saved" toast), Snapshots appear on Files only.
    await drawExtraLine(page, driver, 30);
    const alphaCount = activeSketchEntityCount(await harness.readDocument());
    await assertSettingsHasSaveAndNoSnapshots(page);
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('file-save-as-dialog')).toHaveCount(0);
    await expect(page.getByTestId('toast-bar')).toContainText('Saved');
    await assertFilesShowsSnapshots(page, 'Alpha Plate');

    // Re-check Settings still omits Snapshots even after a manual snapshot exists.
    await assertSettingsHasSaveAndNoSnapshots(page);
    await page.keyboard.press('Escape');

    // 4. Save As new name, then Save As overwrite existing with confirmation & reload persistence.
    const viewport = page.viewportSize();
    const isInner = testInfo.project.name === 'inner-screen-touch' && viewport !== null;
    const crease = viewport ? viewport.width / 2 : 0;
    await testSaveAsOverwriteAndReload({ page, driver, harness, isInner, crease, alphaCount });
    await driver.dispose();
  });
});
