import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import { resetSketchScene } from './scenarioHelpers.ts';

async function enterScanAndImportSample(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await ctx.page.keyboard.press('Alt+5');
  await expect(ctx.page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'scan');
  await expect(ctx.page.getByTestId('scan-import-panel')).toBeVisible();
  await ctx.page.getByTestId('scan-import-sample').click();
  await expect(ctx.page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
    timeout: 30_000,
  });
}

/** Reproduces `scan-01-overview-import`: Scan Mode (Alt+5) with imported point cloud. */
export async function runScan01OverviewScenario(ctx: FrameScenarioContext): Promise<void> {
  await enterScanAndImportSample(ctx);
  await expect(ctx.page.getByTestId('rail-scan-crop')).toBeEnabled();
}

/** Reproduces `scan-02-crop-clean`: Scan Mode Crop Box & Outlier panel with live crop box. */
export async function runScan02CropCleanScenario(ctx: FrameScenarioContext): Promise<void> {
  await enterScanAndImportSample(ctx);
  await ctx.page.getByTestId('rail-scan-crop').click();
  await expect(ctx.page.getByTestId('scan-crop-clean-panel')).toBeVisible();
}

/** Reproduces `scan-03-decimate-reconstruct`: Reconstructed surface + Decimate panel. */
export async function runScan03DecimateReconstructScenario(
  ctx: FrameScenarioContext,
): Promise<void> {
  await enterScanAndImportSample(ctx);
  await ctx.page.getByTestId('rail-scan-reconstruct').click();
  await expect(ctx.page.getByTestId('scan-reconstruct-panel')).toBeVisible();
  await ctx.page.getByTestId('scan-recon-depth').fill('5');
  await ctx.page.getByTestId('scan-recon-apply').click();
  await expect
    .poll(
      async () =>
        Number(
          (await ctx.page.getByTestId('world-view-canvas').getAttribute('data-scan-triangles')) ??
            '0',
        ),
      { timeout: 30_000 },
    )
    .toBeGreaterThan(10);
  await ctx.page.getByTestId('rail-scan-decimate').click();
  await expect(ctx.page.getByTestId('scan-decimate-panel')).toBeVisible();
}

/** Reproduces `scan-04-slice-to-sketch`: Planar Section Slice panel with contour loops. */
export async function runScan04SliceToSketchScenario(ctx: FrameScenarioContext): Promise<void> {
  await enterScanAndImportSample(ctx);
  await ctx.page.getByTestId('rail-scan-slice').click();
  await expect(ctx.page.getByTestId('scan-slice-panel')).toBeVisible();
  await expect(ctx.page.getByTestId('scan-slice-loops')).toContainText('closed');
}

/** Reproduces `scan-05-inner-screen`: Crease-safe inner screen with Scan Decimate panel. */
export async function runScan05InnerScreenScenario(ctx: FrameScenarioContext): Promise<void> {
  await ctx.page.setViewportSize({ width: 752, height: 835 });
  await enterScanAndImportSample(ctx);
  await ctx.page.getByTestId('rail-scan-decimate').click();
  await expect(ctx.page.getByTestId('scan-decimate-panel')).toBeVisible();
}
