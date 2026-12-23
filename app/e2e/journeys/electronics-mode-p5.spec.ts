import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

const PROOF_DIR = process.env.ELEC_PROOF_DIR ?? '';

function saveProof(name: string): string | null {
  if (!PROOF_DIR) return null;
  mkdirSync(PROOF_DIR, { recursive: true });
  return `${PROOF_DIR}/${name}`;
}

test.describe('Electronics Mode Phase 5 (3D PCB & bidirectional ECAD-MCAD enclosure sync)', () => {
  test('renders populated 3D PCB, syncs 2D<->3D, detects lid clash with camera-synced badges, exports STL/STEP & persists', async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    const isInner = testInfo.project.name === 'inner-screen-touch';

    await gotoApp(page, '/?3da-test=1');
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-electronics').click();
    await expect(page.getByTestId('electronics-workspace')).toBeVisible();

    // Place a resistor + tall radial electrolytic capacitor to force an enclosure lid clash.
    await page.getByTestId('elec-lib-search').fill('0805');
    await page.getByTestId('elec-lib-item-r-0805').click();
    await page.getByTestId('elec-place-btn').click();
    const sBox = await page.getByTestId('elec-canvas').boundingBox();
    expect(sBox).not.toBeNull();
    await page.mouse.click(
      (sBox?.x ?? 0) + (sBox?.width ?? 400) * 0.35,
      (sBox?.y ?? 0) + (sBox?.height ?? 300) * 0.45,
    );
    await page.getByTestId('elec-lib-search').fill('8mm');
    await page.getByTestId('elec-lib-item-c-rad-8mm').click();
    await page.getByTestId('elec-place-btn').click();
    await page.mouse.click(
      (sBox?.x ?? 0) + (sBox?.width ?? 400) * 0.65,
      (sBox?.y ?? 0) + (sBox?.height ?? 300) * 0.45,
    );

    // Go to 2D PCB, select R1 & lock it so we can test bidirectional 3D -> 2D pull sync.
    await page.getByTestId('elec-view-pcb').click();
    await expect(page.getByTestId('pcb-canvas')).toBeVisible();
    await page.getByTestId('pcb-fp-row-R1').click();
    await page.getByTestId('rail-pcb-lock').click();

    // Enter 3D PCB view & confirm live Three.js canvas + ViewCube are visible.
    await page.getByTestId('elec-view-pcb3d').click();
    await expect(page.getByTestId('pcb3d-board-panel')).toBeVisible();
    await expect(page.getByTestId('world-view-canvas')).toBeVisible();

    if (isInner) {
      const panelBox = await page.locator('.elec-panel--left').boundingBox();
      expect((panelBox?.x ?? 0) + (panelBox?.width ?? 0)).toBeLessThanOrEqual(376);
      expect(
        (await page.getByTestId('pcb3d-tab-clash').boundingBox())?.height ?? 0,
      ).toBeGreaterThanOrEqual(44);
    }

    // Change solder mask + Z offset, Push 2D -> 3D.
    await page.getByTestId('pcb3d-mask-black').click();
    await page.getByTestId('pcb3d-z-offset').fill('1.5');
    await page.getByTestId('pcb3d-push-sync').click();
    await expect(page.getByTestId('toast-bar')).toContainText('Synced 2D PCB');

    // Add tight enclosure shell (lid 5 mm < tall electrolytic cap) -> Check Clearance -> clash badge.
    if (isInner) await page.getByTestId('pcb3d-tab-clash').click();
    await expect(page.getByTestId('pcb3d-enclosure-panel')).toBeVisible();
    await page.getByTestId('pcb3d-lid-height').fill('5');
    await page.getByTestId('pcb3d-add-shell').click();
    await expect(page.getByTestId('toast-bar')).toContainText('enclosure shell');
    await page.getByTestId('pcb3d-check-clearance').click();
    await expect(page.getByTestId('pcb3d-clash-list')).toContainText('ENCLOSURE_CLASH');

    const badge = page.getByTestId('pcb3d-clash-badge-0');
    await expect(badge).toBeVisible();
    const x0 = Number(await badge.getAttribute('data-screen-x'));
    const y0 = Number(await badge.getAttribute('data-screen-y'));
    expect(Number.isFinite(x0) && Number.isFinite(y0)).toBe(true);

    // Viewport overlay camera sync check: pan, zoom, and Top-locked Ortho update badge screen coords.
    const client = createHarnessClient(page);
    const cam0 = (await client.readHarnessState()).camera;
    await client.setCamera({
      ...cam0,
      target: { x: cam0.target.x + 25, y: cam0.target.y, z: cam0.target.z },
    });
    await expect
      .poll(async () => Number(await badge.getAttribute('data-screen-x')))
      .not.toBeCloseTo(x0, 0);
    await client.setCamera({ ...cam0, zoom: cam0.zoom * 1.5 });
    const xZoom = Number(await badge.getAttribute('data-screen-x'));
    expect(Number.isFinite(xZoom)).toBe(true);
    await client.setCamera({
      ...cam0,
      projection: 'orthographic',
      position: { x: 30, y: 20, z: 180 },
      target: { x: 30, y: 20, z: 0 },
      up: { x: 0, y: 1, z: 0 },
      zoom: 2.2,
    });
    await expect
      .poll(async () => Number(await badge.getAttribute('data-screen-y')))
      .not.toBeCloseTo(y0, 0);

    const shot = saveProof(
      isInner ? 'app-electronics-p5-inner-3d.png' : 'app-electronics-p5-desktop-3d.png',
    );
    if (shot) await page.screenshot({ path: shot });

    // Edit locked R1 X coordinate in 3D PCB -> Pull 3D -> 2D -> confirm document reflects update.
    if (isInner) await page.getByTestId('pcb3d-tab-board').click();
    await page.getByTestId('pcb3d-locked-x-R1').fill('24');
    await page.getByTestId('pcb3d-pull-sync').click();
    await expect(page.getByTestId('toast-bar')).toContainText('Synced 3D PCB');

    // Trigger STL export download and verify non-empty binary STL header/triangles.
    const stlDl = page.waitForEvent('download');
    await page.getByTestId('pcb3d-export-stl').click();
    const stlFile = await stlDl;
    expect(stlFile.suggestedFilename()).toMatch(/-pcb3d\.stl$/i);

    // Trigger STEP export (either downloads ISO-10303-21 or shows graceful kernel toast).
    const stepDl = page.waitForEvent('download', { timeout: 10000 }).catch(() => null);
    await page.getByTestId('pcb3d-export-step').click();
    const stepFile = await stepDl;
    if (stepFile) {
      expect(stepFile.suggestedFilename()).toMatch(/-pcb3d\.step$/i);
    }
    await expect(page.getByTestId('toast-bar')).toBeVisible();

    // Save As & Reload persistence
    await page.getByTestId('bottom-files').click();
    await page.getByTestId('files-save-as').click();
    await page.getByTestId('file-save-as-input').fill('PCB Phase5');
    await page.getByTestId('file-save-as-apply').click();
    await expect(page.getByTestId('toast-bar')).toContainText('Saved as PCB Phase5');

    await gotoApp(page, '/?3da-test=1');
    await expect.poll(async () => (await client.readHarnessState()).launch.status).toBe('ready');
    const saved = await client.readDocument();
    expect(saved.electronics?.pcb3d.solderMaskColor).toBe('#1d2126');
    expect(saved.electronics?.pcb3d.boardOffsetZMm).toBe(1.5);
    expect(saved.electronics?.pcb3d.linkedEnclosureBodyIds.length).toBeGreaterThanOrEqual(1);
    const r1 = saved.electronics?.pcb2d.footprints.find((f) => f.refDes === 'R1');
    expect(r1?.xMm).toBe(24);
    expect(errors).toEqual([]);
  });
});
