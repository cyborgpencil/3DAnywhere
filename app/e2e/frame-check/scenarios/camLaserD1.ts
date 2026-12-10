import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';

async function openLaserPanel(ctx: FrameScenarioContext): Promise<void> {
  await ctx.page.keyboard.press('Alt+6');
  await expect(ctx.page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
  await ctx.page.getByTestId('rail-cam-laser').click();
  await expect(ctx.page.getByTestId('cam-laser-panel')).toBeVisible();
}

/** Reproduces `cam-laser-d1-01-generate`: xTool D1 Pro vector/image generation controls. */
export async function runCamLaserD101GenerateScenario(ctx: FrameScenarioContext): Promise<void> {
  await openLaserPanel(ctx);
  await expect(ctx.page.getByTestId('cam-laser-machine')).toHaveValue('xtool-d1-pro');
  await ctx.page.getByTestId('cam-laser-generate-btn').click();
  await expect(ctx.page.getByTestId('cam-laser-gen-summary')).toContainText('Holes first', {
    timeout: 25_000,
  });
}

/** Reproduces `cam-laser-d1-02-simulate`: burn preview canvas & job metrics from exported G-code. */
export async function runCamLaserD102SimulateScenario(ctx: FrameScenarioContext): Promise<void> {
  await openLaserPanel(ctx);
  await ctx.page.getByTestId('cam-laser-generate-btn').click();
  await expect(ctx.page.getByTestId('cam-laser-gen-summary')).toBeVisible({ timeout: 25_000 });
  await ctx.page.getByTestId('cam-laser-tab-simulate').click();
  await expect(ctx.page.getByTestId('cam-laser-burn-canvas')).toBeVisible();
  await expect(ctx.page.getByTestId('cam-laser-sim-stats')).toContainText('Burn ', {
    timeout: 25_000,
  });
}

/** Reproduces `cam-laser-d1-03-connect`: safety prompt, hold/stop, tmp.gcode, gated direct send. */
export async function runCamLaserD103ConnectScenario(ctx: FrameScenarioContext): Promise<void> {
  await openLaserPanel(ctx);
  await ctx.page.getByTestId('cam-laser-generate-btn').click();
  await expect(ctx.page.getByTestId('cam-laser-gen-summary')).toBeVisible({ timeout: 25_000 });
  await ctx.page.getByTestId('cam-laser-tab-connect').click();
  await expect(ctx.page.getByTestId('cam-laser-connect-panel')).toBeVisible();
  await expect(ctx.page.getByTestId('cam-laser-wifi-upload-btn')).toBeDisabled();
  await expect(pageBtnOrWait(ctx)).toBeDisabled();
}

function pageBtnOrWait(ctx: FrameScenarioContext) {
  return ctx.page.getByTestId('cam-laser-usb-send-btn');
}
