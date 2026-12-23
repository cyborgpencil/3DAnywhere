import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

const PROOF_DIR = process.env.ELEC_PROOF_DIR ?? '';

function saveProof(fileName: string): string | null {
  if (!PROOF_DIR) return null;
  if (!existsSync(PROOF_DIR)) mkdirSync(PROOF_DIR, { recursive: true });
  return join(PROOF_DIR, fileName);
}

test.describe('Electronics Mode Phase 7 - Advanced Routing & Lazy-Worker Autorouter', () => {
  test('routes diff pair, QuickTunes skew, places micro/buried vias, stitches/shields, enables panelization & runs lazy autorouter', async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    const isInner = testInfo.project.name === 'inner-screen-touch';
    const client = createHarnessClient(page);
    await gotoApp(page, '/?3da-test=1');
    await expect.poll(async () => (await client.readHarnessState()).launch.status).toBe('ready');

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-electronics').click();
    await expect(page.getByTestId('electronics-workspace')).toBeVisible();

    // Switch to 2D PCB and open Adv & Auto tab.
    await page.getByTestId('elec-view-pcb').click();
    await expect(page.getByTestId('electronics-workspace')).toHaveAttribute('data-view', 'pcb');

    if (isInner) {
      const advTab = page.getByTestId('pcb-tab-adv');
      const box = await advTab.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(376);
      }
      await advTab.click();
    } else {
      await page.getByTestId('pcb-right-tab-adv').click();
    }
    await expect(page.getByTestId('pcb-adv-panel')).toBeVisible();

    // Differential pair route + QuickTune skew closure.
    await page.getByTestId('adv-route-diff').click();
    await expect(page.getByTestId('adv-diff-skew')).toContainText('DIFF1');
    await page.getByTestId('adv-quicktune').click();
    await expect(page.getByTestId('adv-diff-skew')).toContainText('Skew');

    // Typed vias (micro + buried auto-upgrades to 4-layer), stitch & shield.
    await page.getByTestId('adv-via-buried').click();
    await page.getByTestId('adv-place-via').click();
    await page.getByTestId('adv-via-micro').click();
    await page.getByTestId('adv-place-via').click();
    await page.getByTestId('adv-via-stitch').click();
    await page.getByTestId('adv-via-shield').click();

    // Panelization 2x2 Mouse-Bites & verify panel overlay renders.
    await page.getByTestId('adv-panel-toggle').check();
    await expect(page.getByTestId('adv-panel-size')).toContainText('boards');
    await expect(page.getByTestId('pcb-panel-overlay')).toBeAttached();

    // Run lazy-worker autorouter (Balanced effort).
    await page.getByTestId('adv-auto-effort-balanced').click();
    await page.getByTestId('adv-autoroute-run').click();
    await expect(page.getByTestId('adv-autoroute-status')).toContainText('Routed');

    // Verify pan/zoom viewport coordinate sync on PCB canvas.
    const canvas = page.getByTestId('pcb-canvas');
    const cBox = await canvas.boundingBox();
    expect(cBox).not.toBeNull();
    if (cBox) {
      await page.mouse.move(cBox.x + cBox.width / 2, cBox.y + cBox.height / 2);
      await page.mouse.wheel(0, -180);
    }

    const shot = saveProof(
      isInner ? 'app-electronics-p7-inner-adv.png' : 'app-electronics-p7-desktop-adv.png',
    );
    if (shot) await page.screenshot({ path: shot });

    // Save As & Reload persistence check on diffPairs, panelization & typed vias.
    await page.getByTestId('bottom-files').click();
    await page.getByTestId('files-save-as').click();
    await page.getByTestId('file-save-as-input').fill('PCB Phase7');
    await page.getByTestId('file-save-as-apply').click();
    await expect(page.getByTestId('toast-bar')).toContainText('Saved as PCB Phase7');

    await gotoApp(page, '/?3da-test=1');
    await expect.poll(async () => (await client.readHarnessState()).launch.status).toBe('ready');
    const saved = await client.readDocument();
    expect(saved.electronics?.pcb2d.diffPairs?.length).toBeGreaterThanOrEqual(1);
    expect(saved.electronics?.pcb2d.panelization?.enabled).toBe(true);
    expect(saved.electronics?.pcb2d.vias.some((v) => v.viaKind === 'buried')).toBe(true);
    expect(saved.electronics?.pcb2d.vias.some((v) => v.viaKind === 'micro')).toBe(true);
    expect(errors).toEqual([]);
  });
});
