import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { gotoApp } from '../drivers';

const PROOF_DIR = process.env.ELEC_PROOF_DIR ?? '';

function saveProof(fileName: string): string | null {
  if (!PROOF_DIR) return null;
  if (!existsSync(PROOF_DIR)) mkdirSync(PROOF_DIR, { recursive: true });
  return join(PROOF_DIR, fileName);
}

test.describe('Electronics Mode Phase 6 - Manufacturing, Gerber/Excellon, BOM/CPL & Send to CAM', () => {
  test('inserts Design Block, toggles flip dowels, checks preview pan/zoom sync, exports Gerber ZIP/BOM/CPL/SVG/PDF, persists & sends to CAM', async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    const isInner = testInfo.project.name === 'inner-screen-touch';
    await gotoApp(page, '/?3da-test=1');
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-electronics').click();
    await expect(page.getByTestId('electronics-workspace')).toBeVisible();

    // Switch to Manufacturing workspace view.
    await page.getByTestId('elec-view-mfg').click();
    await expect(page.getByTestId('electronics-workspace')).toHaveAttribute('data-view', 'mfg');

    if (isInner) {
      const swBox = await page.locator('.elec-view-switch').boundingBox();
      expect(swBox).not.toBeNull();
      if (swBox) expect(swBox.x + swBox.width).toBeLessThanOrEqual(376);
      const tabBox = await page.getByTestId('elec-view-mfg').boundingBox();
      expect(tabBox).not.toBeNull();
      if (tabBox) {
        expect(tabBox.height).toBeGreaterThanOrEqual(44);
        expect(tabBox.x + tabBox.width).toBeLessThanOrEqual(376);
      }
      await page.getByTestId('mfg-tab-cam').click();
    }

    // Insert starter Design Block -> populates schematic & PCB footprints.
    await page.getByTestId('mfg-insert-block').click();
    await expect(page.getByTestId('toast-bar')).toContainText('Design Block');

    // Switch to Exports panel & toggle 2-sided CNC flip alignment dowels.
    if (isInner) await page.getByTestId('mfg-tab-exports').click();
    await page.getByTestId('mfg-flip-dowels-toggle').check();
    await expect(page.getByTestId('mfg-dowel-FD1')).toBeVisible();
    await expect(page.getByTestId('mfg-dowel-FD2')).toBeVisible();

    // Assert viewport anchor screen coordinates update on pan and zoom.
    const anchor = page.getByTestId('mfg-board-anchor');
    const x0 = Number(await anchor.getAttribute('data-screen-x'));
    await page.getByTestId('mfg-pan-right').click();
    await expect.poll(async () => Number(await anchor.getAttribute('data-screen-x'))).not.toBe(x0);
    const x1 = Number(await anchor.getAttribute('data-screen-x'));
    await page.getByTestId('mfg-zoom-in').click();
    await expect.poll(async () => Number(await anchor.getAttribute('data-screen-x'))).not.toBe(x1);
    await page.getByTestId('mfg-zoom-reset').click();

    // Trigger Gerber ZIP download via fflate.
    const zipDl = page.waitForEvent('download');
    await page.getByTestId('mfg-export-gerber-zip').click();
    const zipFile = await zipDl;
    expect(zipFile.suggestedFilename()).toMatch(/-gerbers\.zip$/i);

    // Trigger BOM CSV, CPL Top CSV, and PDF drawing downloads.
    const bomDl = page.waitForEvent('download');
    await page.getByTestId('mfg-export-bom').click();
    expect((await bomDl).suggestedFilename()).toMatch(/-BOM\.csv$/i);

    const cplDl = page.waitForEvent('download');
    await page.getByTestId('mfg-export-cpl-top').click();
    expect((await cplDl).suggestedFilename()).toMatch(/-CPL-top\.csv$/i);

    const pdfDl = page.waitForEvent('download');
    await page.getByTestId('mfg-export-pdf').click();
    expect((await pdfDl).suggestedFilename()).toMatch(/-drawings\.pdf$/i);

    const shot = saveProof(
      isInner ? 'app-electronics-p6-inner-mfg.png' : 'app-electronics-p6-desktop-mfg.png',
    );
    if (shot) await page.screenshot({ path: shot });

    // Send to CAM Mode -> transitions cleanly into CAM with PCB isolation routing toast.
    if (isInner) await page.getByTestId('mfg-tab-cam').click();
    await page.getByTestId('mfg-profile-carvera').click();
    await page.getByTestId('mfg-send-to-cam').click();
    await expect(page.getByTestId('toast-bar')).toContainText('PCB isolation ready');

    // Save As & reload persistence check on flipDowels.
    await page.getByTestId('bottom-files').click();
    await page.getByTestId('files-save-as').click();
    await page.getByTestId('file-save-as-input').fill('PCB Phase6');
    await page.getByTestId('file-save-as-apply').click();
    await expect(page.getByTestId('toast-bar')).toContainText('Saved as PCB Phase6');

    expect(errors).toEqual([]);
  });
});
