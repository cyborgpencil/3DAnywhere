import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';

/** Opens Sketch 1 on XY with the Rectangle tool active (matches desk-01-sketch-main). */
export async function runDesk01Scenario(ctx: FrameScenarioContext): Promise<void> {
  await ctx.harness.reset({ deterministicIds: true, withActiveSketch: true });
  await ctx.page.getByTestId('rail-tool-sketch.rect').click();
  await expect(ctx.page.getByTestId('tool-popup')).toBeVisible();
}
