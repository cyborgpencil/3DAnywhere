import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function expectVolumeBetween(
  harness: HarnessClient,
  minVol: number,
  maxVol: number,
): Promise<number> {
  let measured = 0;
  await expect
    .poll(
      async () => {
        const shapes = (await harness.readHarnessState()).model?.shapes ?? [];
        if (shapes.length === 0) return false;
        measured = shapes.reduce((sum, s) => sum + s.volumeMm3, 0);
        return measured >= minVol && measured <= maxVol;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  return measured;
}

async function applyExtrudeAndClose(page: Page): Promise<void> {
  const panel = page.getByTestId('extrude-panel');
  await page.getByTestId('extrude-apply').click();
  await expect
    .poll(
      async () =>
        (await panel.count()) === 0 || (await panel.getAttribute('data-applied')) === 'true',
    )
    .toBe(true);
  if ((await panel.count()) > 0) await page.getByTestId('extrude-cancel').click();
  await expect(panel).toHaveCount(0);
}

test.describe('Hole tool journey', () => {
  test('places multi-point Hole on top face, switches types, commits single undo step, and opens from command search', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(540_000);

    await page.goto('/');
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    // Draw a 40 x 30 rectangle (160 x 120 px at 4 px/mm) and extrude 10 mm -> 12,000 mm^3.
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -80, dy: 60 });
    await driver.tap({ dx: 80, dy: -60 });
    await page.getByTestId('tool-popup-apply').click();

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await waitForKernel(page);
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    await applyExtrudeAndClose(page);
    await expectVolumeBetween(harness, 11_990, 12_010);

    // Keep the default oblique view (a locked Top view hides the 3D canvas); the top face sits just above center.
    // Open Hole from the Part left rail.
    const holeBtn = page.getByTestId('rail-part-hole');
    await expect(holeBtn).toBeEnabled();
    await holeBtn.click();
    await expect(page.getByTestId('hole-panel')).toBeVisible();
    await expect(page.getByTestId('hole-diameter')).toContainText('6.40 mm');
    await expect(page.getByTestId('hole-apply')).toBeDisabled();

    // Check Counterbore and Countersink conditional rows appear cleanly, then return to Simple.
    await page.getByTestId('hole-type-counterbore').click();
    await expect(page.getByTestId('hole-cb-diameter')).toBeVisible();
    await expect(page.getByTestId('hole-cb-depth')).toBeVisible();
    await page.getByTestId('hole-type-countersink').click();
    await expect(page.getByTestId('hole-cs-diameter')).toBeVisible();
    await expect(page.getByTestId('hole-cs-angle')).toBeVisible();
    await page.getByTestId('hole-type-simple').click();

    const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
    if (!canvasBox) throw new Error('world-view-canvas missing boundingBox');
    const cx = canvasBox.x + canvasBox.width / 2;
    const cy = canvasBox.y + canvasBox.height / 2 - 25;

    // Hover shows live X / Y readout in the face plane; two clicks place 2 holes in one feature.
    await page.mouse.move(cx - 30, cy);
    await expect(page.getByTestId('hole-hover-readout')).toBeVisible();
    await page.mouse.click(cx - 30, cy);
    await page.mouse.click(cx + 30, cy);
    await expect(page.getByTestId('hole-point-chip-0')).toBeVisible();
    await expect(page.getByTestId('hole-point-chip-1')).toBeVisible();
    await expect(page.getByTestId('hole-result')).toContainText('Holes 2');
    await expect(page.getByTestId('hole-apply')).toBeEnabled();

    // Apply -> 1 timeline row (Hole 1), volume reduced by two Ø6.40 × 10 mm holes (~11,356.6 mm^3).
    await page.getByTestId('hole-apply').click();
    await expect(page.getByTestId('hole-panel')).toHaveCount(0);
    const expectedVol = 12_000 - 2 * Math.PI * 3.2 * 3.2 * 10;
    await expectVolumeBetween(harness, expectedVol - 25, expectedVol + 25);

    const docAfter = await harness.readDocument();
    const compAfter = docAfter.nodes[docAfter.activeComponentId];
    expect(compAfter?.kind).toBe('component');
    if (compAfter?.kind === 'component') {
      expect(compAfter.features.map((f) => f.name)).toEqual(['Extrude 1', 'Hole 1']);
    }

    // One Ctrl+Z removes Hole 1 and restores full 12,000 mm^3 volume; Ctrl+Y restores Hole 1.
    await page.keyboard.press('Control+z');
    await expectVolumeBetween(harness, 11_990, 12_010);
    await page.keyboard.press('Control+y');
    await expectVolumeBetween(harness, expectedVol - 25, expectedVol + 25);

    // Command search opens Hole and Esc cancels it.
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-search')).toBeVisible();
    await page.getByTestId('command-search-input').fill('Hole');
    await page.getByTestId('command-search-item-tool.hole').click();
    await expect(page.getByTestId('hole-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('hole-panel')).toHaveCount(0);
  });
});
