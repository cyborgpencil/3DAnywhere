import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver, enterNumericValue, gotoApp } from '../drivers';

const PROOF_DIR = process.env.ELEC_PROOF_DIR ?? '';

function saveProof(name: string): string | null {
  if (!PROOF_DIR) return null;
  mkdirSync(PROOF_DIR, { recursive: true });
  return `${PROOF_DIR}/${name}`;
}

test.describe('Electronics Mode Phase 3 (2D PCB, Sketch-to-PCB, IPC-2152/2221 & Z Fold)', () => {
  test('syncs mechanical sketch to 2D PCB, cross-probes, routes Top/Via/Bottom, sizes via IPC calculator, checks fold crease & persists', async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    const isInner = testInfo.project.name === 'inner-screen-touch';

    // Default URL (NO ?flag-electronicsMode=1 required — flag is ON by default in Phase 3)
    await gotoApp(page, '/?3da-test=1');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      // 1. Draw a 70x45 mm closed mechanical sketch (drives Sketch-to-PCB)
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 120, dy: -80 });
      await page.getByTestId('popup-field-width').click();
      await enterNumericValue(page, driver.kind, '70', 'next');
      await enterNumericValue(page, driver.kind, '45', 'done');
      await page.getByTestId('tool-popup-apply').click();

      // 2. Enter Electronics Mode via Mode dropdown (default ON, no Alt+digit)
      await page.getByTestId('mode-dropdown').click();
      const elecItem = page.getByTestId('mode-electronics');
      await expect(elecItem).toBeVisible();
      await expect(elecItem.locator('kbd')).toHaveCount(0);
      await elecItem.click();
      await expect(page.getByTestId('electronics-workspace')).toBeVisible();

      // 3. Place two 0805 resistors in Schematic and label both pin-1s with +12V
      await page.getByTestId('elec-lib-search').fill('0805');
      await page.getByTestId('elec-lib-item-r-0805').click();
      await page.getByTestId('elec-place-btn').click();
      const schCanvas = page.getByTestId('elec-canvas');
      const sBox = await schCanvas.boundingBox();
      expect(sBox).not.toBeNull();
      await page.mouse.click(
        (sBox?.x ?? 0) + (sBox?.width ?? 400) * 0.35,
        (sBox?.y ?? 0) + (sBox?.height ?? 300) * 0.45,
      );
      await expect(page.getByTestId('elec-part-R1')).toBeVisible();
      await page.mouse.click(
        (sBox?.x ?? 0) + (sBox?.width ?? 400) * 0.65,
        (sBox?.y ?? 0) + (sBox?.height ?? 300) * 0.45,
      );
      await expect(page.getByTestId('elec-part-R2')).toBeVisible();

      // Wire R1 and R2 together so a live net + ratsnest airwire exists on 2D PCB
      await page.getByTestId('rail-elec-wire').click();
      await page.mouse.click(
        (sBox?.x ?? 0) + (sBox?.width ?? 400) * 0.38,
        (sBox?.y ?? 0) + (sBox?.height ?? 300) * 0.45,
      );
      await page.mouse.click(
        (sBox?.x ?? 0) + (sBox?.width ?? 400) * 0.62,
        (sBox?.y ?? 0) + (sBox?.height ?? 300) * 0.45,
      );

      // 4. Switch to 2D PCB workspace
      await page.getByTestId('elec-view-pcb').click();
      const pcbCanvas = page.getByTestId('pcb-canvas');
      await expect(pcbCanvas).toBeVisible();
      await expect(page.getByTestId('pcb-fp-R1')).toBeVisible();
      await expect(page.getByTestId('pcb-fp-R2')).toBeVisible();

      // Inner-screen crease-safety & touch-target assertions
      if (isInner) {
        const panelBox = await page.locator('.elec-panel--left').boundingBox();
        const canvasBox = await pcbCanvas.boundingBox();
        expect((panelBox?.x ?? 0) + (panelBox?.width ?? 0)).toBeLessThanOrEqual(376);
        expect(canvasBox?.x ?? 0).toBeGreaterThanOrEqual(380);
        const topBtn = await page.getByTestId('pcb-layer-top').boundingBox();
        const viaBtn = await page.getByTestId('pcb-drop-via').boundingBox();
        const a45Btn = await page.getByTestId('pcb-angle-45').boundingBox();
        expect(topBtn?.height ?? 0).toBeGreaterThanOrEqual(44);
        expect(viaBtn?.height ?? 0).toBeGreaterThanOrEqual(44);
        expect(a45Btn?.height ?? 0).toBeGreaterThanOrEqual(44);
      }

      // 5. Sketch-to-PCB sync + add locked M3 hole
      if (isInner) await page.getByTestId('pcb-tab-board').click();
      await page.getByTestId('pcb-sync-sketch').click();
      await expect(page.getByTestId('pcb-linked-sketch-badge')).toContainText('Sketch 1');
      await page.getByTestId('pcb-add-hole').click();
      await expect(page.getByTestId('pcb-hole-row-MH1')).toBeVisible();

      // 6. Back-annotation, flip to bottom, lock footprint, cross-probe back to Schematic
      await page.getByTestId('pcb-fp-row-R1').click();
      await page.getByTestId('pcb-field-refdes').fill('R10');
      await page.getByTestId('pcb-field-value').fill('4.7k');
      await page.getByTestId('pcb-apply-annotation').click();
      await expect(page.getByTestId('pcb-fp-R10')).toBeVisible();
      await page.getByTestId('pcb-fp-flip').click();
      await expect(page.getByTestId('pcb-fp-R10')).toHaveAttribute('data-side', 'bottom');
      await page.getByTestId('pcb-fp-lock').click();
      await expect(page.getByTestId('pcb-fp-R10')).toHaveAttribute('data-locked', 'true');

      // Verify cross-probe button jumps to Schematic and keeps edited value
      await page.getByTestId('pcb-cross-probe').click();
      await expect(page.getByTestId('elec-part-R10')).toBeVisible();
      await page.getByTestId('elec-view-pcb').click();
      await expect(pcbCanvas).toBeVisible();

      // 7. Route a 45 deg Top trace + drop a Via (switches to Bottom) + finish route
      await page.getByTestId('rail-pcb-route').click();
      await page.getByTestId('pcb-angle-45').click();
      const cBox = await pcbCanvas.boundingBox();
      expect(cBox).not.toBeNull();
      const cx = (cBox?.x ?? 0) + (cBox?.width ?? 400) * 0.4;
      const cy = (cBox?.y ?? 0) + (cBox?.height ?? 300) * 0.45;
      await page.mouse.click(cx, cy);
      await page.getByTestId('pcb-drop-via').click();
      await expect(page.getByTestId('pcb-layer-bottom')).toHaveAttribute('aria-pressed', 'true');
      await page.mouse.click(cx + 40, cy + 20);
      await page.keyboard.press('Escape');

      // 8. IPC-2152/2221 calculator (12V 3A preset -> 1.37 mm / 53.8 mil, recommended 1.40 mm) & apply to Power net class
      if (isInner) await page.getByTestId('pcb-tab-ipc').click();
      await page.getByTestId('ipc-preset-12v').click();
      await expect(page.getByTestId('ipc-result-mm')).toContainText('1.37 mm');
      await expect(page.getByTestId('ipc-result-mil')).toContainText('53.8 mil');
      await page.getByTestId('ipc-apply-width').click();
      await expect(page.getByTestId('pcb-nc-width-nc-power')).toContainText('1.40mm');

      // 9. Coordinate sync check on pan & zoom
      const beforePanX = Number(await page.getByTestId('pcb-fp-R10').getAttribute('data-screen-x'));
      await page.getByTestId('pcb-pan-right').click();
      const afterPanX = Number(await page.getByTestId('pcb-fp-R10').getAttribute('data-screen-x'));
      expect(afterPanX).toBeCloseTo(beforePanX + 40, 0);

      const beforeZoom = Number(await pcbCanvas.getAttribute('data-px-per-mm'));
      await page.getByTestId('pcb-zoom-in').click();
      const afterZoom = Number(await pcbCanvas.getAttribute('data-px-per-mm'));
      expect(afterZoom).toBeGreaterThan(beforeZoom);

      await page.getByTestId('pcb-fit').click();
      const shot = saveProof(
        isInner ? 'app-electronics-p3-inner-pcb.png' : 'app-electronics-p3-desktop-pcb.png',
      );
      if (shot) await page.screenshot({ path: shot });

      // 10. Save As & Reload persistence of Schema 18 PCB state
      await page.getByTestId('bottom-files').click();
      await page.getByTestId('files-save-as').click();
      await expect(page.getByTestId('file-save-as-dialog')).toBeVisible();
      await page.getByTestId('file-save-as-input').fill('PCB Phase3');
      await page.getByTestId('file-save-as-apply').click();
      await expect(page.getByTestId('toast-bar')).toContainText('Saved as PCB Phase3');

      await gotoApp(page, '/?3da-test=1');
      await expect
        .poll(async () => (await createHarnessClient(page).readHarnessState()).launch.status)
        .toBe('ready');
      const savedDoc = await createHarnessClient(page).readDocument();
      expect(savedDoc.electronics?.pcb2d.linkedSketchId).not.toBeNull();
      expect(savedDoc.electronics?.pcb2d.mountingHoles?.length).toBeGreaterThanOrEqual(1);
      expect(
        savedDoc.electronics?.pcb2d.footprints.some(
          (f) => f.refDes === 'R10' && f.side === 'bottom' && f.locked,
        ),
      ).toBe(true);
      expect(savedDoc.electronics?.netClasses.find((c) => c.id === 'nc-power')?.traceWidthMm).toBe(
        1.4,
      );
      expect(errors).toEqual([]);
    } finally {
      await driver.dispose();
    }
  });
});
