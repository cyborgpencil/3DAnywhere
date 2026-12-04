import { expect, test, type Page } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  type HarnessClient,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function expectRevolveVolume(
  harness: HarnessClient,
  expectedMm3: number,
  tolerance = 0.005,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status !== 'ok' || model.shapes.length !== 1) return false;
        const vol = model.shapes[0]?.volumeMm3 ?? 0;
        return Math.abs(vol - expectedMm3) / expectedMm3 <= tolerance;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
}

test.describe('Revolve tool journey', () => {
  test('revolves an off-axis rectangle 180° via desktop panel, undoes/redoes, and opens from Command search', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(540_000);

    await page.goto('/');
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    // Draw an off-axis 20x20 rectangle on XY: x in [10, 30], y in [-10, 10] (4 px/mm).
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: 40, dy: 40 });
    await driver.tap({ dx: 120, dy: -40 });
    await page.getByTestId('tool-popup-apply').click();

    // Enter Part mode (keeping the default oblique view) and open Revolve.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-revolve').click();
    await waitForKernel(page);
    await expect(page.getByTestId('revolve-panel')).toBeVisible();
    await expect(page.getByTestId('world-view-canvas')).toBeVisible();

    // Pick Y base axis explicitly, switch to One side, enter 180° + Tab (not Enter), then click OK.
    await page.getByTestId('revolve-axis-y').click();
    await page.getByTestId('revolve-mode-one-side').click();
    await page.getByTestId('revolve-angle').click();
    await enterNumericValue(page, 'mouse', 180, 'done');
    await expect(page.getByTestId('revolve-apply')).toBeEnabled();
    await page.getByTestId('revolve-apply').click();
    await expect(page.getByTestId('revolve-panel')).toHaveCount(0);

    // Volume = (180/360) * 2 * pi * 20 * 400 = 8000 * pi ~ 25132.74 mm3.
    await expectRevolveVolume(harness, 8000 * Math.PI);
    const docAfter = await harness.readDocument();
    const comp = docAfter.nodes[docAfter.activeComponentId];
    expect(comp?.kind).toBe('component');
    if (comp?.kind === 'component') {
      expect(comp.features.some((f) => f.kind === 'revolve' && f.name === 'Revolve 1')).toBe(true);
    }

    // One undo removes Revolve 1; redo restores it.
    await page.keyboard.press('Control+z');
    await expect
      .poll(async () => {
        const d = await harness.readDocument();
        const c = d.nodes[d.activeComponentId];
        return c?.kind === 'component' ? c.features.length : -1;
      })
      .toBe(0);
    await page.keyboard.press('Control+y');
    await expectRevolveVolume(harness, 8000 * Math.PI);

    // Command Search opens Revolve; Esc closes it.
    await page.keyboard.press('Control+k');
    const searchInput = page.getByTestId('command-search-input');
    await expect(searchInput).toBeVisible();
    await searchInput.fill('Revolve');
    await searchInput.press('Enter');
    await expect(page.getByTestId('revolve-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('revolve-panel')).toHaveCount(0);
  });
});
