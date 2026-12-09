import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import { drawCenteredRect, resetSketchScene } from './scenarioHelpers.ts';

/** Reproduces `svg-mode-01-overview`: SVG Mode (Alt+4) left rail and active sketch canvas. */
export async function runSvgMode01Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await drawCenteredRect(ctx.page, ctx.driver);
  await ctx.page.keyboard.press('Alt+4');
  await expect(ctx.page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'svg');
  await expect(ctx.page.getByTestId('rail-svg-trace')).toBeVisible();
}

/** Reproduces `svg-mode-04-trace`: Image Trace panel open with a closed boundary drawn. */
export async function runSvgMode04TraceScenario(ctx: FrameScenarioContext): Promise<void> {
  await runSvgMode01Scenario(ctx);
  await ctx.page.getByTestId('rail-svg-trace').click();
  await expect(ctx.page.getByTestId('trace-panel')).toBeVisible();
  await ctx.driver.tap({ dx: -100, dy: 100 });
  await ctx.driver.tap({ dx: 90, dy: 100 });
  await ctx.driver.tap({ dx: 90, dy: -100 });
  await ctx.driver.tap({ dx: -100, dy: -100 });
  await ctx.driver.tap({ dx: -100, dy: 100 });
  await expect(ctx.page.getByTestId('trace-boundary-polygon')).toBeAttached();
}
