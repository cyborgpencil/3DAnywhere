import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

const PROOF_DIR = process.env.ELEC_PROOF_DIR ?? '';

function saveProof(name: string): string | null {
  if (!PROOF_DIR) return null;
  mkdirSync(PROOF_DIR, { recursive: true });
  return `${PROOF_DIR}/${name}`;
}

test.describe('Electronics Mode Phase 4 (routing assists, copper pours, 4-layer & DRC presets)', () => {
  test('supports Quick Route, Walk/Push toggles, 4-layer stackup, clipper2-ts copper pours, keepouts, teardrops, DRC presets & reload persistence', async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    const isInner = testInfo.project.name === 'inner-screen-touch';

    await gotoApp(page, '/?3da-test=1');
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-electronics').click();
    await expect(page.getByTestId('electronics-workspace')).toBeVisible();

    // Place 2 resistors + wire to create an unrouted net on 2D PCB
    await page.getByTestId('elec-lib-search').fill('0805');
    await page.getByTestId('elec-lib-item-r-0805').click();
    await page.getByTestId('elec-place-btn').click();
    const sBox = await page.getByTestId('elec-canvas').boundingBox();
    expect(sBox).not.toBeNull();
    await page.mouse.click(
      (sBox?.x ?? 0) + (sBox?.width ?? 400) * 0.35,
      (sBox?.y ?? 0) + (sBox?.height ?? 300) * 0.45,
    );
    await page.mouse.click(
      (sBox?.x ?? 0) + (sBox?.width ?? 400) * 0.65,
      (sBox?.y ?? 0) + (sBox?.height ?? 300) * 0.45,
    );
    await page.getByTestId('rail-elec-wire').click();
    await page.mouse.click(
      (sBox?.x ?? 0) + (sBox?.width ?? 400) * 0.38,
      (sBox?.y ?? 0) + (sBox?.height ?? 300) * 0.45,
    );
    await page.mouse.click(
      (sBox?.x ?? 0) + (sBox?.width ?? 400) * 0.62,
      (sBox?.y ?? 0) + (sBox?.height ?? 300) * 0.45,
    );

    // Switch to 2D PCB
    await page.getByTestId('elec-view-pcb').click();
    const pcbCanvas = page.getByTestId('pcb-canvas');
    await expect(pcbCanvas).toBeVisible();

    // Inner-screen crease safety & touch target checks
    if (isInner) {
      const panelBox = await page.locator('.elec-panel--left').boundingBox();
      const canvasBox = await pcbCanvas.boundingBox();
      expect((panelBox?.x ?? 0) + (panelBox?.width ?? 0)).toBeLessThanOrEqual(376);
      expect(canvasBox?.x ?? 0).toBeGreaterThanOrEqual(380);
      expect(
        (await page.getByTestId('pcb-tab-drc').boundingBox())?.height ?? 0,
      ).toBeGreaterThanOrEqual(44);
    }

    // 4-Layer stackup reveals In1 / In2 inside layer pill
    await page.getByTestId('pcb-layers-4').click();
    await expect(page.getByTestId('pcb-layer-in1')).toBeVisible();
    await expect(page.getByTestId('pcb-layer-in2')).toBeVisible();

    // Walk Around, Push & Shove, and Quick Route finish
    await page.getByTestId('pcb-assist-walk-around').click();
    await expect(page.getByTestId('pcb-assist-walk-around')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByTestId('pcb-assist-push-shove').click();
    await expect(page.getByTestId('pcb-assist-push-shove')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('pcb-quick-route').click();
    await expect(page.getByTestId('pcb-ratsnest-count')).toContainText('0 unrouted');

    // Open Pours & DRC tab -> add hatched pour + keepout + teardrops
    if (isInner) await page.getByTestId('pcb-tab-drc').click();
    else await page.getByTestId('pcb-right-tab-drc').click();
    await expect(page.getByTestId('pcb-drc-panel')).toBeVisible();
    await page.getByTestId('pcb-add-pour').click();
    await page.getByTestId('pcb-pour-fill-pour-1-top').click();
    await expect(page.getByTestId('pcb-pour-pour-1-top')).toBeVisible();
    await page.getByTestId('pcb-add-keepout').click();
    await expect(page.getByTestId('pcb-keepout-ko-1')).toBeVisible();
    await page.getByTestId('pcb-toggle-teardrops').check();

    // Switch to Shop CNC Milled DRC preset & run DRC -> verify 4-layer violation + clickable focus ring
    await page.getByTestId('drc-preset-shop-cnc').click();
    await expect(page.getByTestId('drc-preset-rules')).toContainText('0.40mm');
    await expect(page.getByTestId('drc-preset-rules')).toContainText('0.8mm drill');
    await page.getByTestId('pcb-drc-run').click();
    await expect(page.getByTestId('pcb-drc-list')).toContainText('CNC_LAYER_COUNT');
    await page.getByTestId('pcb-drc-item-0').click();
    await expect(page.getByTestId('pcb-drc-focus-ring')).toBeVisible();

    // Coordinate sync check on pan/zoom
    const beforePanX = Number(await page.getByTestId('pcb-fp-R1').getAttribute('data-screen-x'));
    await page.getByTestId('pcb-pan-right').click();
    const afterPanX = Number(await page.getByTestId('pcb-fp-R1').getAttribute('data-screen-x'));
    expect(afterPanX).toBeCloseTo(beforePanX + 40, 0);
    await page.getByTestId('pcb-fit').click();

    const shot = saveProof(
      isInner ? 'app-electronics-p4-inner-drc.png' : 'app-electronics-p4-desktop-drc.png',
    );
    if (shot) await page.screenshot({ path: shot });

    // Save As & Reload persistence
    await page.getByTestId('bottom-files').click();
    await page.getByTestId('files-save-as').click();
    await page.getByTestId('file-save-as-input').fill('PCB Phase4');
    await page.getByTestId('file-save-as-apply').click();
    await expect(page.getByTestId('toast-bar')).toContainText('Saved as PCB Phase4');

    await gotoApp(page, '/?3da-test=1');
    await expect
      .poll(async () => (await createHarnessClient(page).readHarnessState()).launch.status)
      .toBe('ready');
    const saved = await createHarnessClient(page).readDocument();
    expect(saved.electronics?.pcb2d.layerCount).toBe(4);
    expect(saved.electronics?.pcb2d.drcPreset).toBe('shop-cnc');
    expect(saved.electronics?.pcb2d.teardropsEnabled).toBe(true);
    expect(saved.electronics?.pcb2d.pours?.length).toBe(1);
    expect(saved.electronics?.pcb2d.keepouts?.length).toBe(1);
    expect(errors).toEqual([]);
  });
});
