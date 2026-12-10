import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import { extrudeCenteredBox } from './scenarioHelpers.ts';

async function seedBoxAndEnterCam(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.page.keyboard.press('Alt+6');
  await expect(ctx.page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
}

/** Reproduces `cam-v2-01-heightmap-sim-gouge`: Heightmap simulation + warnings + Sim .nc button. */
export async function runCamV201HeightmapSimScenario(ctx: FrameScenarioContext): Promise<void> {
  await seedBoxAndEnterCam(ctx);
  await ctx.page.getByTestId('rail-cam-ops25d').click();
  await expect(ctx.page.getByTestId('cam-25d-panel')).toBeVisible();
  await ctx.page.getByTestId('cam-25d-kind-adaptive-2d').click();
  await ctx.page.getByTestId('cam-25d-generate').click();
  await expect(ctx.page.getByTestId('cam-25d-summary')).toBeVisible({ timeout: 25_000 });
  await ctx.page.getByTestId('cam-25d-close').click();

  await ctx.page.getByTestId('rail-cam-simulate').click();
  await expect(ctx.page.getByTestId('cam-sim-panel')).toBeVisible();
  await ctx.page.getByTestId('cam-sim-run-btn').click();
  await expect(ctx.page.getByTestId('cam-sim-stats')).toContainText('Removed:', {
    timeout: 25_000,
  });
  await expect(ctx.page.getByTestId('cam-sim-nc-btn')).toBeVisible();
}

/** Reproduces `cam-v2-02-3d-rough-relief`: BVH 3D Relief & mesh intake card. */
export async function runCamV202RoughReliefScenario(ctx: FrameScenarioContext): Promise<void> {
  await seedBoxAndEnterCam(ctx);
  await ctx.page.getByTestId('rail-cam-roughing').click();
  await expect(ctx.page.getByTestId('cam-roughing-panel')).toBeVisible();
  await ctx.page.getByTestId('cam-rough-relief').click();
  await expect(ctx.page.getByTestId('cam-rough-max-depth')).toBeVisible();
  await expect(ctx.page.getByTestId('cam-rough-mesh-intake')).toContainText('Mesh:');
  await ctx.page.getByTestId('cam-rough-generate-btn').click();
  await expect(ctx.page.getByTestId('cam-rough-summary')).toBeVisible({ timeout: 25_000 });
}

/** Reproduces `cam-v2-03-adaptive-rest-chamfer`: 2.5D Adaptive / Rest / Chamfer panel. */
export async function runCamV203AdaptiveRestChamferScenario(
  ctx: FrameScenarioContext,
): Promise<void> {
  await seedBoxAndEnterCam(ctx);
  await ctx.page.getByTestId('rail-cam-ops25d').click();
  await expect(ctx.page.getByTestId('cam-25d-panel')).toBeVisible();
  await ctx.page.getByTestId('cam-25d-kind-adaptive-2d').click();
  await expect(ctx.page.getByTestId('cam-25d-optimal-load')).toHaveValue('12');
  await ctx.page.getByTestId('cam-25d-generate').click();
  await expect(ctx.page.getByTestId('cam-25d-summary')).toBeVisible({ timeout: 25_000 });
}
