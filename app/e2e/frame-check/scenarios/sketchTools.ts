import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import { drawCenteredRect, resetSketchScene } from './scenarioHelpers.ts';

/**
 * Reproduces `sketch-tools-04-offset`: prepares a closed 60 x 40 mm sketch profile
 * for side-by-side layout comparison (the Offset sketch tool itself is queued in AGENTS.md #8).
 */
export async function runSketchTools04OffsetScenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await drawCenteredRect(ctx.page, ctx.driver);
  await ctx.page.getByTestId('rail-select').click();
  await ctx.driver.tap({ dx: 0, dy: -80 });
  await expect(ctx.page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
}
