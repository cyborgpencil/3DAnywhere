import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import { resetSketchScene } from './scenarioHelpers.ts';

/** Reproduces `motion-05-mode-desktop`: Motion Mode (`Alt+7`), rail, and bottom playback bar. */
export async function runMotion05ModeDesktopScenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await ctx.page.getByTestId('mode-dropdown').click();
  await ctx.page.getByTestId('mode-motion').click();
  await expect(ctx.page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'motion');
  await expect(ctx.page.getByTestId('motion-transport')).toBeVisible();
  await expect(ctx.page.getByTestId('rail-motion-joint')).toBeVisible();
}
