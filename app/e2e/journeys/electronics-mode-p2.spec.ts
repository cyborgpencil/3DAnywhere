import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

const PROOF_DIR = process.env.ELEC_PROOF_DIR ?? '';

function saveProof(name: string): string | null {
  if (!PROOF_DIR) return null;
  mkdirSync(PROOF_DIR, { recursive: true });
  return `${PROOF_DIR}/${name}`;
}

test.describe('Electronics Mode Phase 2 (schematic depth & ERC)', () => {
  test('supports multi-sheet, title block, buses, multi-gate, variants, ERC jump, exports, and reload persistence', async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    const isInner = testInfo.project.name === 'inner-screen-touch';

    await page.goto('/?3da-test=1&flag-electronicsMode=1');
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-electronics').click();
    await expect(page.getByTestId('electronics-workspace')).toBeVisible();

    if (isInner) {
      const panelBox = await page.locator('.elec-panel--left').boundingBox();
      const stageBox = await page.getByTestId('elec-canvas').boundingBox();
      expect((panelBox?.x ?? 0) + (panelBox?.width ?? 0)).toBeLessThanOrEqual(376);
      expect(stageBox?.x ?? 0).toBeGreaterThanOrEqual(380);
      const ercTabBox = await page.getByTestId('elec-tab-erc').boundingBox();
      expect(ercTabBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    // Place multi-gate LM358 on Sheet 1
    await page.getByTestId('elec-lib-search').fill('lm358');
    await page.getByTestId('elec-lib-item-ic-lm358-dual').click();
    await page.getByTestId('elec-place-btn').click();
    const canvas = page.getByTestId('elec-canvas');
    const cBox = await canvas.boundingBox();
    expect(cBox).not.toBeNull();
    await page.mouse.click(
      (cBox?.x ?? 0) + (cBox?.width ?? 400) * 0.42,
      (cBox?.y ?? 0) + (cBox?.height ?? 300) * 0.45,
    );
    await expect(page.getByTestId('elec-part-U1')).toBeVisible();

    // Draw ranged bus DATA[0..3]
    await page.getByTestId('rail-elec-bus').click();
    await page.mouse.click(
      (cBox?.x ?? 0) + (cBox?.width ?? 400) * 0.25,
      (cBox?.y ?? 0) + (cBox?.height ?? 300) * 0.3,
    );
    await page.mouse.click(
      (cBox?.x ?? 0) + (cBox?.width ?? 400) * 0.72,
      (cBox?.y ?? 0) + (cBox?.height ?? 300) * 0.3,
    );
    await expect(canvas).toContainText('DATA[0..3]');

    // Switch to Inspect tab -> invoke next gate (U1B), swap pins, change package, add variant & DNP
    await page.getByTestId('rail-elec-select').click();
    await page.getByTestId('elec-part-U1').click();
    if (isInner) await page.getByTestId('elec-tab-inspect').click();
    else await page.getByTestId('elec-right-tab-inspect').click();
    await page.getByTestId('elec-act-next-gate').click();
    await expect(page.getByTestId('elec-part-U1')).toHaveCount(2);
    await page.getByTestId('elec-act-swap-pins').click();
    await page.getByTestId('elec-pkg-variant-select').selectOption('DIP-8');

    await page.getByTestId('elec-variant-name-input').fill('No-Debug');
    await page.getByTestId('elec-variant-add').click();
    await page.getByTestId('elec-act-dnp').click();
    await expect(page.getByTestId('elec-act-dnp')).toContainText('DNP: ON');

    // Add custom attribute & export Part List CSV + Netlist
    await page.getByTestId('elec-attr-key').fill('Tolerance');
    await page.getByTestId('elec-attr-val').fill('1%');
    await page.getByTestId('elec-attr-add').click();
    await page.getByTestId('elec-export-partlist').click();
    await expect(page.getByTestId('elec-export-preview')).toContainText('U1,LM358,DIP-8,,DNP');
    await page.getByTestId('elec-export-netlist').click();
    await expect(page.getByTestId('elec-export-preview')).toContainText(
      '# 3DAnywhere Electronics Netlist',
    );

    // Sheets tab: add Sheet 2, verify title block edit & bus member chips
    if (isInner) await page.getByTestId('elec-tab-sheets').click();
    else await page.getByTestId('elec-right-tab-sheets').click();
    await page.getByTestId('elec-sheet-add').click();
    await expect(page.getByTestId('elec-sheet-tab-2')).toBeVisible();
    await page.getByTestId('elec-tb-title').fill('Sensor Board');
    await expect(page.getByTestId('elec-titleblock-svg')).toContainText('Sensor Board');
    await expect(page.getByTestId('elec-bus-member-DATA0')).toBeVisible();

    // Run ERC -> verify findings across sheets -> click finding to jump back to Sheet 1 + focus ring
    if (isInner) await page.getByTestId('elec-tab-erc').click();
    else await page.getByTestId('elec-right-tab-erc').click();
    await page.getByTestId('elec-erc-run').click();
    await expect(page.getByTestId('elec-erc-summary')).toContainText('err');
    await page.getByTestId('elec-erc-item-0').click();
    await expect(page.getByTestId('elec-erc-focus')).toBeVisible();
    await expect(page.getByTestId('elec-status-strip')).toContainText('Sheet 1');

    // Coordinate sync check on pan/zoom
    const beforePanX = Number(
      await page.getByTestId('elec-part-U1').first().getAttribute('data-screen-x'),
    );
    await page.getByTestId('elec-pan-right').click();
    const afterPanX = Number(
      await page.getByTestId('elec-part-U1').first().getAttribute('data-screen-x'),
    );
    expect(afterPanX).toBeCloseTo(beforePanX + 40, 0);

    const shot = saveProof(
      isInner ? 'app-electronics-p2-inner-erc.png' : 'app-electronics-p2-desktop-erc.png',
    );
    if (shot) await page.screenshot({ path: shot });

    // Save As & Reload persistence for Phase 2 fields
    await page.getByTestId('bottom-files').click();
    await page.getByTestId('files-save-as').click();
    await page.getByTestId('file-save-as-input').fill('Elec P2 Board');
    await page.getByTestId('file-save-as-apply').click();
    await expect(page.getByTestId('toast-bar')).toContainText('Saved as Elec P2 Board');

    await gotoApp(page, '/?3da-test=1&flag-electronicsMode=1');
    await expect
      .poll(async () => (await createHarnessClient(page).readHarnessState()).launch.status)
      .toBe('ready');
    const savedDoc = await createHarnessClient(page).readDocument();
    expect(savedDoc.schemaVersion).toBe(18);
    expect(savedDoc.electronics?.sheets).toHaveLength(2);
    expect(savedDoc.electronics?.sheets[0]?.buses?.[0]?.name).toBe('DATA[0..3]');
    expect(savedDoc.electronics?.sheets[1]?.titleBlock?.title).toBe('Sensor Board');
    expect(savedDoc.electronics?.variants?.some((v) => v.name === 'No-Debug')).toBe(true);
    expect(savedDoc.electronics?.pcb2d.footprints).toHaveLength(1);
    expect(savedDoc.electronics?.pcb2d.footprints[0]?.footprintId).toBe('DIP-8');
    expect(errors).toEqual([]);
  });
});
