import { expect, type Page } from '@playwright/test';
import type { HarnessClient, InputDriver } from '../../drivers/index.ts';

const KERNEL_WAIT_MS = 480_000;

/** Resets into a fresh active Sketch 1 with solver ready. */
export async function resetSketchScene(harness: HarnessClient): Promise<void> {
  await harness.waitForSolverReady();
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
}

/** Draws a 60 x 40 mm closed rectangle centered on origin inside active Sketch 1 and applies it. */
export async function drawCenteredRect(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -120, dy: 80 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();
}

/** Draws a single horizontal open line segment inside active Sketch 1 and returns to Select. */
export async function drawOpenLine(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('rail-tool-sketch.line').click();
  await driver.tap({ dx: -100, dy: 0 });
  await driver.tap({ dx: 100, dy: 0 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-select').click();
}

/** Switches to Part mode and awaits kernel readiness. */
export async function switchToPartAndWaitKernel(page: Page, harness: HarnessClient): Promise<void> {
  await harness.startKernel();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

/** Draws a centered 60 x 40 mm rectangle and extrudes it into a solid box in Part mode. */
export async function extrudeCenteredBox(
  page: Page,
  harness: HarnessClient,
  driver: InputDriver,
): Promise<void> {
  await resetSketchScene(harness);
  await drawCenteredRect(page, driver);
  await switchToPartAndWaitKernel(page, harness);
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-apply')).toBeEnabled();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expect
    .poll(async () => ((await harness.readHarnessState()).model?.shapes.length ?? 0) > 0, {
      timeout: 60_000,
    })
    .toBe(true);
}
