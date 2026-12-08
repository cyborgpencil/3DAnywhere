import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';

/** Opens Sketch 1 on XY with the Rectangle tool active (matches desk-01-sketch-main). */
export async function runDesk01Scenario(ctx: FrameScenarioContext): Promise<void> {
  await ctx.harness.reset({ deterministicIds: true, withActiveSketch: true });
  await expect(ctx.page.getByTestId('sketch-svg')).toHaveAttribute('data-grid-visible', 'true');
  await ctx.page.getByTestId('rail-tool-sketch.rect').click();
  await expect(ctx.page.getByTestId('tool-popup')).toBeVisible();
}

/** Verifies default ground/sketch grid visibility alongside Settings (matches spb-07). */
export async function runSpb07GridScenario(ctx: FrameScenarioContext): Promise<void> {
  await ctx.harness.reset({ deterministicIds: true, withActiveSketch: true });
  await expect(ctx.page.getByTestId('sketch-svg')).toHaveAttribute('data-grid-visible', 'true');
  await ctx.page.getByTestId('rail-settings').click();
  await expect(ctx.page.getByTestId('settings-menu')).toBeVisible();
  await expect(ctx.page.getByTestId('settings-locked-view-grid')).toContainText('ON');
}
