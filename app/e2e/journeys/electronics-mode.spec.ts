import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

const PROOF_DIR = process.env.ELEC_PROOF_DIR ?? '';

function saveProof(name: string): string | null {
  if (!PROOF_DIR) return null;
  mkdirSync(PROOF_DIR, { recursive: true });
  return `${PROOF_DIR}/${name}`;
}

test.describe('Electronics Mode Phase 1', () => {
  test('is enabled by default in Mode dropdown (no Alt+digit) and hidden when opted out (?flag-electronicsMode=0)', async ({
    page,
  }) => {
    await page.goto('/?3da-test=1');
    await page.getByTestId('mode-dropdown').click();
    const elecItem = page.getByTestId('mode-electronics');
    await expect(elecItem).toBeVisible();
    await expect(elecItem.locator('kbd')).toHaveCount(0);

    await page.goto('/?3da-test=1&flag-electronicsMode=0');
    await page.getByTestId('mode-dropdown').click();
    await expect(page.getByTestId('mode-electronics')).toHaveCount(0);
  });

  test('opens via dropdown (no Alt+digit), edits/wires parts, syncs coords on pan/zoom, persists on reload, and checks crease safety', async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/?3da-test=1&flag-electronicsMode=1');
    await page.getByTestId('mode-dropdown').click();
    const elecItem = page.getByTestId('mode-electronics');
    await expect(elecItem).toBeVisible();
    await expect(elecItem.locator('kbd')).toHaveCount(0);
    await elecItem.click();

    await expect(page.getByTestId('electronics-workspace')).toBeVisible();
    await expect(page.getByTestId('elec-library-panel')).toBeVisible();

    const isInner = testInfo.project.name === 'inner-screen-touch';
    if (isInner) {
      const panelBox = await page.locator('.elec-panel--left').boundingBox();
      const stageBox = await page.getByTestId('elec-canvas').boundingBox();
      expect(panelBox).not.toBeNull();
      expect(stageBox).not.toBeNull();
      expect((panelBox?.x ?? 0) + (panelBox?.width ?? 0)).toBeLessThanOrEqual(376);
      expect(stageBox?.x ?? 0).toBeGreaterThanOrEqual(380);
      const tabBox = await page.getByTestId('elec-tab-parts').boundingBox();
      expect(tabBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    // Search library & place AMS1117-3.3
    await page.getByTestId('elec-lib-search').fill('ams1117');
    await page.getByTestId('elec-lib-item-reg-ams1117-3v3').click();
    await page.getByTestId('elec-place-btn').click();
    const canvas = page.getByTestId('elec-canvas');
    const cBox = await canvas.boundingBox();
    expect(cBox).not.toBeNull();
    const cx = (cBox?.x ?? 0) + (cBox?.width ?? 400) * 0.45;
    const cy = (cBox?.y ?? 0) + (cBox?.height ?? 300) * 0.45;
    await page.mouse.click(cx, cy);
    await expect(page.getByTestId('elec-part-U1')).toBeVisible();

    // Place 0805 resistor
    await page.getByTestId('elec-lib-search').fill('0805');
    await page.getByTestId('elec-lib-item-r-0805').click();
    await page.getByTestId('elec-place-btn').click();
    await page.mouse.click((cBox?.x ?? 0) + (cBox?.width ?? 400) * 0.72, cy);
    await expect(page.getByTestId('elec-part-R1')).toBeVisible();

    // Place +3V3 power symbol, wire, net label, and No-Connect
    await page.getByTestId('elec-quick-pwr-3v3').click();
    await page.mouse.click(cx, (cBox?.y ?? 0) + (cBox?.height ?? 300) * 0.25);
    await page.getByTestId('rail-elec-wire').click();
    await page.mouse.click(cx, (cBox?.y ?? 0) + (cBox?.height ?? 300) * 0.3);
    await page.mouse.click((cBox?.x ?? 0) + (cBox?.width ?? 400) * 0.6, cy);
    await page.getByTestId('rail-elec-label').click();
    await page.mouse.click((cBox?.x ?? 0) + (cBox?.width ?? 400) * 0.6, cy);
    await expect(page.getByTestId('elec-label-+3V3')).toHaveCount(1);
    await page.getByTestId('rail-elec-nc').click();
    await page.mouse.click(
      (cBox?.x ?? 0) + (cBox?.width ?? 400) * 0.35,
      (cBox?.y ?? 0) + (cBox?.height ?? 300) * 0.62,
    );
    await expect(page.getByTestId('elec-nc')).toHaveCount(1);

    // Coordinate sync check on pan and zoom
    const beforePanX = Number(await page.getByTestId('elec-part-U1').getAttribute('data-screen-x'));
    await page.getByTestId('elec-pan-right').click();
    const afterPanX = Number(await page.getByTestId('elec-part-U1').getAttribute('data-screen-x'));
    expect(afterPanX).toBeCloseTo(beforePanX + 40, 0);

    const beforeZoomScale = Number(await canvas.getAttribute('data-px-per-mm'));
    await page.getByTestId('elec-zoom-in').click();
    const afterZoomScale = Number(await canvas.getAttribute('data-px-per-mm'));
    expect(afterZoomScale).toBeGreaterThan(beforeZoomScale);

    const shot = saveProof(
      isInner ? 'app-electronics-inner-schematic.png' : 'app-electronics-desktop-schematic.png',
    );
    if (shot) await page.screenshot({ path: shot });

    // Edit RefDes/Value/MPN, Rotate, Mirror, Copy/Paste, Delete
    await page.getByTestId('rail-elec-select').click();
    await page.getByTestId('elec-part-R1').click();
    if (isInner) await page.getByTestId('elec-tab-inspect').click();
    await expect(page.getByTestId('elec-part-fields')).toBeVisible();
    await page.getByTestId('elec-field-value').fill('4.7k');
    await page.getByTestId('elec-field-value').press('Enter');
    await page.getByTestId('elec-field-mpn').fill('RC0805FR-4K7');
    await page.getByTestId('elec-field-mpn').press('Enter');
    await page.getByTestId('elec-field-refdes').fill('R10');
    await page.getByTestId('elec-field-refdes').press('Enter');
    await expect(page.getByTestId('elec-part-R10')).toBeVisible();
    await expect(page.getByTestId('elec-net-list')).toBeVisible();

    await page.getByTestId('elec-act-rotate').click();
    await page.getByTestId('elec-act-mirror').click();
    await page.getByTestId('elec-act-copy').click();
    await page.getByTestId('elec-act-paste').click();
    await expect(page.getByTestId('elec-part-R1')).toBeVisible();
    await page.getByTestId('elec-act-delete').click();
    await expect(page.getByTestId('elec-part-R1')).toHaveCount(0);

    // Units switch + Undo/Redo
    await page.getByTestId('elec-unit-mil').click();
    await expect(page.getByTestId('elec-status-strip')).toContainText('mil');
    await page.keyboard.press('Control+z');
    await expect(page.getByTestId('elec-status-strip')).toContainText('mm');
    await page.keyboard.press('Control+y');
    await expect(page.getByTestId('elec-status-strip')).toContainText('mil');

    // Save project via Files menu & verify reload restores Schema 18 electronics schematic data
    await page.getByTestId('bottom-files').click();
    await page.getByTestId('files-save-as').click();
    await expect(page.getByTestId('file-save-as-dialog')).toBeVisible();
    await page.getByTestId('file-save-as-input').fill('Elec Board');
    await page.getByTestId('file-save-as-apply').click();
    await expect(page.getByTestId('toast-bar')).toContainText('Saved as Elec Board');

    await gotoApp(page, '/?3da-test=1&flag-electronicsMode=1');
    await expect
      .poll(async () => (await createHarnessClient(page).readHarnessState()).launch.status)
      .toBe('ready');
    const savedDoc = await createHarnessClient(page).readDocument();
    expect(savedDoc.schemaVersion).toBe(18);
    const savedElec = savedDoc.electronics;
    expect(savedElec?.sheets[0]?.parts.some((p) => p.refDes === 'R10' && p.value === '4.7k')).toBe(
      true,
    );
    expect(savedElec?.sheets[0]?.noConnects.length).toBeGreaterThanOrEqual(1);
    expect(savedElec?.sheets[0]?.netLabels.length).toBeGreaterThanOrEqual(1);

    // Verify Part mode switch works cleanly with zero errors
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(page.getByTestId('electronics-workspace')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
