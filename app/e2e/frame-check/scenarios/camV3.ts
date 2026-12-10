import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import { extrudeCenteredBox } from './scenarioHelpers.ts';

async function seedBoxAndEnterCam(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.page.keyboard.press('Alt+6');
  await expect(ctx.page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
}

/** Reproduces `cam-v3-01-waterline-pencil`: Waterline, Scallop & Pencil Finishing panel. */
export async function runCamV301WaterlinePencilScenario(ctx: FrameScenarioContext): Promise<void> {
  await seedBoxAndEnterCam(ctx);
  await ctx.page.getByTestId('rail-cam-finishing').click();
  await expect(ctx.page.getByTestId('cam-finishing-panel')).toBeVisible();
  await ctx.page.getByTestId('cam-finish-steep-shallow').click();
  await expect(ctx.page.getByTestId('cam-finish-steep-deg')).toHaveValue('45');
  await expect(ctx.page.getByTestId('cam-finish-cusp')).toHaveValue('0.015');
  await ctx.page.getByTestId('cam-generate-btn').click();
  await expect(ctx.page.getByTestId('cam-status-summary')).toBeVisible({ timeout: 25_000 });
}

/** Reproduces `cam-v3-02-4axis-rotary`: 4th-Axis Rotary (3+1 / Wrap G93) + Cylindrical Sim panel. */
export async function runCamV3024AxisRotaryScenario(ctx: FrameScenarioContext): Promise<void> {
  await seedBoxAndEnterCam(ctx);
  await ctx.page.getByTestId('rail-cam-rotary').click();
  await expect(ctx.page.getByTestId('cam-4axis-panel')).toBeVisible();
  await ctx.page.getByTestId('cam-4axis-mode-wrap').click();
  await ctx.page.getByTestId('cam-4axis-generate-btn').click();
  await expect(ctx.page.getByTestId('cam-4axis-summary')).toBeVisible({ timeout: 25_000 });
  await ctx.page.getByTestId('cam-4axis-sim-btn').click();
  await expect(ctx.page.getByTestId('cam-4axis-sim-stats')).toContainText('Removed:', {
    timeout: 25_000,
  });
}

/** Reproduces `cam-v3-03-probe-send`: Probe Macros & Web Serial XMODEM 8k (direct send gated). */
export async function runCamV303ProbeSendScenario(ctx: FrameScenarioContext): Promise<void> {
  await seedBoxAndEnterCam(ctx);
  await ctx.page.getByTestId('rail-cam-finishing').click();
  await ctx.page.getByTestId('cam-generate-btn').click();
  await expect(ctx.page.getByTestId('cam-status-summary')).toBeVisible({ timeout: 25_000 });
  await ctx.page.getByTestId('cam-finishing-close').click();

  await ctx.page.getByTestId('rail-cam-post').click();
  await expect(ctx.page.getByTestId('cam-post-panel')).toBeVisible();
  await ctx.page.getByTestId('cam-post-tab-probe').click();
  await expect(ctx.page.getByTestId('cam-probe-panel')).toBeVisible();
  await expect(ctx.page.getByTestId('cam-probe-fallback-badge')).toBeVisible();
  await expect(ctx.page.getByTestId('cam-probe-send-usb-btn')).toBeDisabled();
  await ctx.page.getByTestId('cam-probe-emit-btn').click();
  await expect(ctx.page.getByTestId('cam-probe-preview')).toContainText('M495');
}
