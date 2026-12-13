import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import { createHarnessClient, createInputDriver, gotoApp, type InputDriver } from '../drivers';
import { drawCenteredRect, resetSketchScene } from '../frame-check/scenarios/scenarioHelpers';

const SHOT_DIR = process.env.SAVE_AS_WIPE_SHOT_DIR;

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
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

async function openFilesAndCheckSnapshots(
  page: Page,
  expectedName: string,
  expectedCount: number,
  shotName?: string,
): Promise<void> {
  await page.getByTestId('bottom-files').click();
  await expect(page.getByTestId('files-menu')).toBeVisible();
  await expect(page.getByTestId('files-project-name')).toHaveText(expectedName);
  await expect(page.locator('[data-testid^="files-snapshot-"]')).toHaveCount(expectedCount);
  if (shotName) await saveShot(page, shotName);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('files-menu')).toHaveCount(0);
}

async function triggerSaveAsNew(page: Page, name: string): Promise<void> {
  await page.getByTestId('rail-settings').click();
  await page.getByTestId('settings-save-as').click();
  await expect(page.getByTestId('file-save-as-dialog')).toBeVisible();
  await page.getByTestId('file-save-as-input').fill(name);
  await page.getByTestId('file-save-as-apply').click();
  await expect(page.getByTestId('file-save-as-dialog')).toHaveCount(0);
  await expect(page.getByTestId('toast-bar')).toContainText(`Saved as ${name}`);
}

async function triggerSaveAsOverwrite(
  page: Page,
  targetName: string,
  shotName?: string,
): Promise<void> {
  await page.getByTestId('rail-settings').click();
  await page.getByTestId('settings-save-as').click();
  await expect(page.getByTestId('file-save-as-dialog')).toBeVisible();
  const row = page.locator('[data-testid^="file-save-as-item-"]', { hasText: targetName }).first();
  await expect(row).toBeVisible();
  await row.click();
  const confirmDialog = page.getByTestId('file-save-overwrite-dialog');
  await expect(confirmDialog).toBeVisible();
  if (shotName) await saveShot(page, shotName);
  await page.getByTestId('file-save-overwrite-confirm').click();
  await expect(confirmDialog).toHaveCount(0);
  await expect(page.getByTestId('file-save-as-dialog')).toHaveCount(0);
  await expect(page.getByTestId('toast-bar')).toContainText(`Saved over ${targetName}`);
}

async function runSaveAsWipeJourney(page: Page, testInfo: Parameters<typeof createInputDriver>[1]) {
  const isTouch = testInfo.project.name === 'inner-screen-touch';
  await gotoApp(page);
  const harness = createHarnessClient(page);
  const driver = await createInputDriver(page, testInfo);
  await resetSketchScene(harness);
  await drawCenteredRect(page, driver);

  // Save initial project "Bracket Mount" and create multiple prior snapshots
  await triggerSaveAsNew(page, 'Bracket Mount');
  const bracketId = (await harness.readDocument()).id;

  await drawExtraLine(page, driver, 35);
  await page.getByTestId('rail-settings').click();
  await page.getByTestId('settings-save').click();
  await expect(page.getByTestId('toast-bar')).toContainText('Saved');

  await drawExtraLine(page, driver, 60);
  await page.getByTestId('rail-settings').click();
  await page.getByTestId('settings-save').click();
  await expect(page.getByTestId('toast-bar')).toContainText('Saved');

  // Wait for debounced autosave or check that >=2 snapshots exist in Files
  await page.getByTestId('bottom-files').click();
  await expect(page.getByTestId('files-menu')).toBeVisible();
  expect(await page.locator('[data-testid^="files-snapshot-"]').count()).toBeGreaterThanOrEqual(2);
  await page.keyboard.press('Escape');

  // Add newer work, then overwrite SAME project ("Bracket Mount") via Save As -> old snapshots wiped
  await drawExtraLine(page, driver, -35);
  const latestSameCount = activeSketchEntityCount(await harness.readDocument());
  await triggerSaveAsOverwrite(
    page,
    'Bracket Mount',
    isTouch ? 'app-03-saveas-overwrite-inner.png' : 'app-01-saveas-overwrite-desktop.png',
  );
  expect(activeSketchEntityCount(await harness.readDocument())).toBe(latestSameCount);
  await openFilesAndCheckSnapshots(page, 'Bracket Mount', 0);

  // Create second project "Temp Copy", add even newer work, then overwrite "Bracket Mount"
  await triggerSaveAsNew(page, 'Temp Copy');
  const tempCopyId = (await harness.readDocument()).id;
  await drawExtraLine(page, driver, 0);
  const newestCrossCount = activeSketchEntityCount(await harness.readDocument());
  expect(newestCrossCount).toBeGreaterThan(latestSameCount);

  await triggerSaveAsOverwrite(page, 'Bracket Mount');
  expect(activeSketchEntityCount(await harness.readDocument())).toBe(newestCrossCount);
  await openFilesAndCheckSnapshots(page, 'Bracket Mount', 0);

  // Switch away to Temp Copy and back to Bracket Mount, waiting through autosave tick
  await page.waitForTimeout(1600);
  await page.getByTestId('bottom-files').click();
  await page.getByTestId(`files-recent-${tempCopyId}`).click();
  await expect(page.getByTestId('toast-bar')).toContainText('Opened project');
  await page.getByTestId('bottom-files').click();
  await page.getByTestId(`files-recent-${bracketId}`).click();
  await expect(page.getByTestId('toast-bar')).toContainText('Opened project');
  expect(activeSketchEntityCount(await harness.readDocument())).toBe(newestCrossCount);

  // Full page reload must open Bracket Mount cleanly with zero recovery revert and 0 old snapshots
  await gotoApp(page);
  await expect.poll(async () => (await harness.readHarnessState()).launch.status).toBe('ready');
  await expect(page.getByTestId('recovery-prompt')).toHaveCount(0);
  expect(activeSketchEntityCount(await harness.readDocument())).toBe(newestCrossCount);
  await openFilesAndCheckSnapshots(
    page,
    'Bracket Mount',
    0,
    isTouch ? 'app-04-files-wiped-reloaded-inner.png' : 'app-02-files-wiped-reloaded-desktop.png',
  );
  await driver.dispose();
}

test.describe('Save As overwrite preserves latest state and wipes old versions', () => {
  test('desktop: Save As overwrite preserves current geometry across autosave, project switch, and reload', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(180_000);
    await runSaveAsWipeJourney(page, testInfo);
  });

  test('inner-screen: Save As overwrite preserves current geometry and wipes old snapshots', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen-touch journey.');
    test.setTimeout(180_000);
    await runSaveAsWipeJourney(page, testInfo);
  });
});
