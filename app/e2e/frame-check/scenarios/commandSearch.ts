import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import {
  drawCenteredRect,
  extrudeCenteredBox,
  resetSketchScene,
  switchToPartAndWaitKernel,
} from './scenarioHelpers.ts';

/** Reproduces `cmd-01-search`: Command search with pinned RECENT commands on empty query. */
export async function runCmd01SearchScenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await drawCenteredRect(ctx.page, ctx.driver);
  await switchToPartAndWaitKernel(ctx.page, ctx.harness);

  await ctx.page.keyboard.press('/');
  await expect(ctx.page.getByTestId('command-search')).toBeVisible();
  await ctx.page.getByTestId('command-search-input').fill('Fit all');
  await ctx.page.getByTestId('command-search-item-view.fitAll').click();

  await ctx.page.keyboard.press('/');
  await expect(ctx.page.getByTestId('command-search')).toBeVisible();
  await ctx.page.getByTestId('command-search-input').fill('Extrude');
  await ctx.page.getByTestId('command-search-item-tool.extrude').click();
  await ctx.page.keyboard.press('Escape');

  await ctx.page.keyboard.press('/');
  await expect(ctx.page.getByTestId('command-search')).toBeVisible();
  await expect(ctx.page.getByTestId('command-search-recent-hd')).toHaveText('RECENT');
}

/** Reproduces `cmd-02-search-results-disabled`: filtered Command search with enabled + disabled reason rows. */
export async function runCmd02SearchDisabledScenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.page.keyboard.press('/');
  await expect(ctx.page.getByTestId('command-search')).toBeVisible();
  await ctx.page.getByTestId('command-search-input').fill('Boolean');
  await expect(ctx.page.getByTestId('command-search-item-tool.boolean')).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await expect(ctx.page.getByTestId('command-search-reason-tool.boolean')).toHaveText(
    'Needs 2 solid bodies',
  );
}
