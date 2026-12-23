import * as fs from 'node:fs';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { gotoApp } from '../drivers';

const PROOF_DIR = process.env.ELEC_PROOF_DIR ?? '';

function saveProof(page: Page, name: string): Promise<void> {
  if (!PROOF_DIR) return Promise.resolve();
  fs.mkdirSync(PROOF_DIR, { recursive: true });
  return page.screenshot({ path: path.join(PROOF_DIR, name) }).then(() => undefined);
}

test('Electronics Mode Phase 8 — Library Editor, IPC Gen, KiCad Import, Hierarchy & ODB++', async ({
  page,
}, testInfo) => {
  const isInner = testInfo.project.name === 'inner-screen-touch';
  const errors: string[] = [];
  page.on('pageerror', (err) => {
    errors.push(String(err));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await gotoApp(page);
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-electronics').click();
  await expect(page.getByTestId('electronics-workspace')).toBeVisible();

  // Switch to Library Editor workspace
  await page.getByTestId('elec-view-library').click();
  await expect(page.getByTestId('lib-preview-canvas')).toBeVisible();

  // Generate an IPC-7351 SOIC-8 package and verify pad overlay shifts on pan & zoom
  if (isInner) {
    await page.getByTestId('lib-tab-ipc').click();
  } else {
    await page.getByTestId('lib-right-tab-ipc').click();
  }
  await page.getByTestId('ipc-family-SOIC').click();
  await page.getByTestId('ipc-generate-btn').click();
  await expect(page.getByTestId('ipc-generated-name')).toContainText('SOIC127P');

  const pad1 = page.getByTestId('lib-preview-pad-1');
  await expect(pad1).toBeVisible();
  const box0 = await pad1.boundingBox();
  expect(box0).not.toBeNull();

  await page.getByTestId('lib-pan-right').click();
  const boxPan = await pad1.boundingBox();
  expect(boxPan).not.toBeNull();
  expect(Math.abs((boxPan?.x ?? 0) - (box0?.x ?? 0))).toBeGreaterThan(10);

  await page.getByTestId('lib-zoom-in').click();
  const boxZoom = await pad1.boundingBox();
  expect(boxZoom).not.toBeNull();
  expect(Math.abs((boxZoom?.width ?? 0) - (boxPan?.width ?? 0))).toBeGreaterThan(1);
  await page.getByTestId('lib-zoom-fit').click();

  // Import sample KiCad footprint via Library Manager
  if (isInner) {
    await page.getByTestId('lib-tab-mgr').click();
  }
  await page.getByTestId('lib-import-sample-kicad').click();
  await expect(page.getByTestId('lib-manager-panel')).toContainText('2 custom');

  if (isInner) {
    await page.getByTestId('lib-tab-ipc').click();
  }
  await saveProof(
    page,
    isInner ? 'app-electronics-p8-inner-lib.png' : 'app-electronics-p8-desktop-lib.png',
  );

  // Hierarchical sub-sheet + port + module block + viewport pan assertion
  await page.getByTestId('elec-view-schematic').click();
  await page.getByTestId('elec-sheet-bar-add').click();
  if (isInner) await page.getByTestId('elec-tab-sheets').click();
  else await page.getByTestId('elec-right-tab-sheets').click();
  await page.getByTestId('hier-port-add').click();
  await page.getByTestId('elec-sheet-tab-1').click();
  await page.getByTestId('hier-module-place').click();
  const modLayer = page.getByTestId('sch-hierarchy-layer');
  await expect(modLayer).toBeVisible();
  const modBox0 = await modLayer.boundingBox();
  await page.getByTestId('elec-pan-right').click();
  const modBoxPan = await modLayer.boundingBox();
  expect(Math.abs((modBoxPan?.x ?? 0) - (modBox0?.x ?? 0))).toBeGreaterThan(5);

  // ODB++ export button visible in Mfg workspace
  await page.getByTestId('elec-view-mfg').click();
  if (isInner) await page.getByTestId('mfg-tab-exports').click();
  await expect(page.getByTestId('mfg-export-odb')).toBeVisible();
  await page.getByTestId('mfg-export-odb').click();

  expect(errors, `Console/page errors: ${errors.join('\n')}`).toEqual([]);
});
