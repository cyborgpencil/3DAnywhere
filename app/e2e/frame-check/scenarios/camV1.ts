import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import { resetSketchScene } from './scenarioHelpers.ts';

async function seedSketchRectAndEnterCam(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await ctx.page.getByTestId('rail-tool-sketch.rect').click();
  await ctx.driver.tap({ dx: -45, dy: 45 });
  await ctx.driver.tap({ dx: 45, dy: -45 });
  await ctx.page.getByTestId('tool-popup-apply').click();
  await ctx.page.keyboard.press('Alt+6');
  await expect(ctx.page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
}

/** Reproduces `cam-v1-01-tool-library-v2`: Tool Library v2 + presets + CSV bar. */
export async function runCamV1ToolLibraryScenario(ctx: FrameScenarioContext): Promise<void> {
  await seedSketchRectAndEnterCam(ctx);
  await ctx.page.getByTestId('rail-cam-tools').click();
  await expect(ctx.page.getByTestId('cam-tools-panel')).toBeVisible();
  await expect(ctx.page.getByTestId('cam-tools-export-csv')).toBeVisible();
}

/** Reproduces `cam-v1-02-25d-contour-pocket`: 2.5D Contour + generated toolpath. */
export async function runCamV125dScenario(ctx: FrameScenarioContext): Promise<void> {
  await seedSketchRectAndEnterCam(ctx);
  await ctx.page.getByTestId('rail-cam-ops25d').click();
  await expect(ctx.page.getByTestId('cam-25d-panel')).toBeVisible();
  await ctx.page.getByTestId('cam-25d-kind-contour-2d').click();
  await ctx.page.getByTestId('cam-25d-generate').click();
  await expect(ctx.page.getByTestId('cam-25d-summary')).toBeVisible({ timeout: 25_000 });
}

/** Reproduces `cam-v1-03-post-export-viewer`: Multi-op `.nc` post + `;@MKR` + Linter PASS. */
export async function runCamV1PostExportScenario(ctx: FrameScenarioContext): Promise<void> {
  await runCamV125dScenario(ctx);
  await ctx.page.getByTestId('cam-25d-post').click();
  await expect(ctx.page.getByTestId('cam-post-panel')).toBeVisible();
  await expect(ctx.page.getByTestId('cam-post-linter-badge')).toContainText('Linter PASS');
}
