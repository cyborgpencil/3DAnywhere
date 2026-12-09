// Schema 2 workspace save (ARCHITECTURE.md §14, DESIGN.md §10): reopening a project restores the
// mode, the open Part tool panel with its typed value, the Outliner, the projection and view lock
// and the camera, both online and offline and across .3da Export / Import, plus the schema 1 warning.
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { CURRENT_SCHEMA_VERSION } from '@3da/core';
import { strToU8, zipSync } from 'fflate';
import { gotoApp, createHarnessClient, createInputDriver, type HarnessClient } from '../drivers';
import { setExtrudeDepth } from '../drivers/extrudePanel';

const KERNEL_WAIT_MS = 60_000;

async function startKernel(page: Page, harness: HarnessClient): Promise<void> {
  await harness.startKernel();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

/** Reads `projects/<id>/workspace.json` from OPFS (null until the debounced write lands). */
async function storedWorkspace(page: Page, projectId: string): Promise<unknown> {
  return page.evaluate(async (id) => {
    try {
      const root = await navigator.storage.getDirectory();
      const appRoot = await root.getDirectoryHandle('3da');
      const dir = await (await appRoot.getDirectoryHandle('projects')).getDirectoryHandle(id);
      const file = await (await dir.getFileHandle('workspace.json')).getFile();
      const parsed = JSON.parse(await file.text()) as { readonly workspace?: unknown };
      return parsed.workspace ?? null;
    } catch {
      return null;
    }
  }, projectId);
}

async function expectRestored(
  page: Page,
  harness: HarnessClient,
  zoom: number,
  expectOutliner = true,
): Promise<void> {
  await expect(page.getByTestId('app-shell')).toBeVisible();
  await expect(page.getByTestId('recovery-prompt')).toHaveCount(0);
  await startKernel(page, harness);
  await expect(page.getByTestId('extrude-panel')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('extrude-distance')).toContainText('17.5');
  if (expectOutliner) {
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
  } else {
    await expect(page.getByTestId('outliner-panel')).toHaveCount(0);
  }
  const cube = page.getByTestId('view-cube-card');
  await expect(cube).toHaveAttribute('data-projection', 'ortho');
  await expect(cube).toHaveAttribute('data-view-locked', 'top');
  const camera = (await harness.readHarnessState()).camera;
  expect(camera.projection).toBe('orthographic');
  expect(camera.zoom).toBeCloseTo(zoom, 3);
}

test('reopen restores mode, Extrude panel value, Outliner, view lock and camera (online, offline, .3da, schema 1 warning)', async ({
  page,
  context,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
  test.setTimeout(180_000);
  await gotoApp(page);
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);
  try {
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await startKernel(page, harness);
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: 0, dy: 0 });
    await driver.tap({ dx: 120, dy: -80 });
    await page.getByTestId('tool-popup-apply').click();
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-panel')).toBeVisible();
    await setExtrudeDepth(page, '17.5', 'mouse');
    await page.getByTestId('view-cube-ortho').click();
    await page.getByTestId('view-cube-face-top').click();
    await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'top');
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    await harness.saveAcknowledged();
    const doc = await harness.readDocument();
    await expect
      .poll(() => storedWorkspace(page, doc.id), { timeout: 10_000 })
      .toMatchObject({
        mode: 'part',
        toolPanel: { tool: 'extrude' },
        panels: { outliner: true },
        viewLock: 'top',
      });
    const zoom = (await harness.readHarnessState()).camera.zoom;

    await page.reload();
    await expectRestored(page, harness, zoom);
    await page.screenshot({ path: testInfo.outputPath('workspace-restored.png') });

    await expect
      .poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state), {
        timeout: 120_000,
      })
      .toBe('activated');
    if (!(await page.evaluate(() => navigator.serviceWorker.controller !== null))) {
      await page.reload();
      await expectRestored(page, harness, zoom);
    }

    await context.setOffline(true);
    try {
      await page.reload();
      expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
      await expectRestored(page, harness, zoom);
      await page.screenshot({ path: testInfo.outputPath('workspace-restored-offline.png') });
    } finally {
      await context.setOffline(false);
    }

    // Export .3da, start New project, Import .3da and confirm the workspace state returns.
    await page.getByTestId('bottom-files').click();
    const download = page.waitForEvent('download');
    await page.getByTestId('files-export-3da').click();
    const archivePath = testInfo.outputPath('workspace-state.3da');
    await (await download).saveAs(archivePath);
    if (!(await page.getByTestId('files-menu').isVisible())) {
      await page.getByTestId('bottom-files').click();
    }
    await page.getByTestId('files-new-project').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expect(page.getByTestId('outliner-panel')).toHaveCount(0);

    await page.getByTestId('file-open-input').setInputFiles(archivePath);
    await expectRestored(page, harness, zoom, false);

    // Restored panel keeps keyboard contract: Enter applies Extrude.
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
      timeout: 30_000,
    });

    // Schema 1 .3da import shows the Files menu warning once (with tooltip) and Esc closes it.
    const schema1Json = readFileSync(
      new URL('../../packages/io/src/project/golden/schema-1.project.json', import.meta.url),
      'utf8',
    );
    const schema1Path = testInfo.outputPath('schema1.3da');
    writeFileSync(schema1Path, zipSync({ 'project.json': strToU8(schema1Json) }));
    await page.getByTestId('file-open-input').setInputFiles(schema1Path);
    await expect.poll(async () => (await harness.readDocument()).name).toBe('Golden');

    await page.getByTestId('bottom-files').click();
    const warning = page.getByTestId('files-schema-warning');
    await expect(warning).toBeVisible();
    await expect(warning).toContainText(`schema ${String(CURRENT_SCHEMA_VERSION)}`);
    await page.screenshot({ path: testInfo.outputPath('files-menu-schema-warning.png') });
    await warning.hover();
    await expect(page.getByTestId('desktop-tooltip')).toContainText(
      `Older app versions cannot open schema ${String(CURRENT_SCHEMA_VERSION)} files.`,
      { timeout: 2_000 },
    );
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('files-menu')).toHaveCount(0);

    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-menu')).toBeVisible();
    await expect(page.getByTestId('files-schema-warning')).toHaveCount(0);
  } finally {
    await driver.dispose();
  }
});

test('inner-screen smoke: reload restores Part mode and Outliner', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch smoke test.');
  test.setTimeout(300_000);
  await gotoApp(page);
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);
  try {
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: 0, dy: 0 });
    await driver.tap({ dx: 100, dy: -60 });
    await page.getByTestId('tool-popup-apply').click();
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    await harness.saveAcknowledged();
    const doc = await harness.readDocument();
    await expect
      .poll(() => storedWorkspace(page, doc.id), { timeout: 10_000 })
      .toMatchObject({ mode: 'part', panels: { outliner: true } });
    await page.reload();
    await expect(page.getByTestId('app-shell')).toBeVisible();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    await expect(page.getByTestId('mode-dropdown')).toContainText('Part');
  } finally {
    await driver.dispose();
  }
});
