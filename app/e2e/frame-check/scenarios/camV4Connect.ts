import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';

async function openCarveraController(ctx: FrameScenarioContext): Promise<void> {
  await ctx.page.keyboard.press('Alt+6');
  await expect(ctx.page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
  await ctx.page.getByTestId('rail-cam-controller').click();
  await expect(ctx.page.getByTestId('cam-v4-controller-panel')).toBeVisible();
}

/** Reproduces `cam-v4-01-connect-files`: Carvera Air connection, SD list, and gated Send/Play. */
export async function runCamV401ConnectFilesScenario(ctx: FrameScenarioContext): Promise<void> {
  await openCarveraController(ctx);
  await expect(ctx.page.getByTestId('cam-v4-status-dro')).toContainText('CA1');
  await expect(ctx.page.getByTestId('cam-v4-connect-tab')).toBeVisible();
  await expect(ctx.page.getByTestId('cam-v4-upload-btn')).toBeDisabled();
  await expect(ctx.page.getByTestId('cam-v4-play-btn')).toBeDisabled();
}

/** Reproduces `cam-v4-02-jog-spindle`: Jog & Spindle tab (<=13,000 RPM, manual M6, gated OFF). */
export async function runCamV402JogSpindleScenario(ctx: FrameScenarioContext): Promise<void> {
  await openCarveraController(ctx);
  await ctx.page.getByTestId('cam-v4-tab-jog').click();
  await expect(ctx.page.getByTestId('cam-v4-jog-tab')).toBeVisible();
  await expect(ctx.page.getByTestId('cam-v4-spindle-rpm')).toHaveValue('12000');
  await expect(ctx.page.getByTestId('cam-v4-jog-y-plus')).toBeDisabled();
}

/** Reproduces `cam-v4-03-probe-settings`: Probe & Config tab (`M495`, `M370`, `config-get-all`). */
export async function runCamV403ProbeSettingsScenario(ctx: FrameScenarioContext): Promise<void> {
  await openCarveraController(ctx);
  await ctx.page.getByTestId('cam-v4-tab-probe').click();
  await expect(ctx.page.getByTestId('cam-v4-probe-tab')).toBeVisible();
  await expect(ctx.page.getByTestId('cam-v4-probe-cycle')).toHaveValue('autolevel');
  await expect(ctx.page.getByTestId('cam-v4-run-probe-btn')).toBeDisabled();
}
