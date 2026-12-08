import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import { drawCenteredRect, resetSketchScene } from './scenarioHelpers.ts';

/** Reproduces `desktop-extras-02-box-select-hover-status`: hover status pill over sketch line. */
export async function runDesktopExtras02Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await drawCenteredRect(ctx.page, ctx.driver);
  await ctx.page.getByTestId('rail-select').click();
  const canvas = await ctx.page.getByTestId('app-canvas').boundingBox();
  if (canvas) {
    await ctx.page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2 - 80);
  }
  await expect(ctx.page.getByTestId('status-pill')).toBeVisible();
}

/** Reproduces `desktop-extras-03-selection-context-menu`: right-click menu on selected entity. */
export async function runDesktopExtras03Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await drawCenteredRect(ctx.page, ctx.driver);
  await ctx.page.getByTestId('rail-select').click();
  await ctx.driver.tap({ dx: 0, dy: -80 });
  const canvas = await ctx.page.getByTestId('app-canvas').boundingBox();
  if (canvas) {
    await ctx.page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2 - 80, {
      button: 'right',
    });
  }
  await expect(ctx.page.getByTestId('canvas-context-menu')).toBeVisible();
}

/** Reproduces `feature-audit-01-measure-construct`: Measure tool armed in Sketch 1. */
export async function runFeatureAudit01Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await drawCenteredRect(ctx.page, ctx.driver);
  await ctx.page.getByTestId('rail-measure').click();
  await expect(ctx.page.getByTestId('rail-measure')).toHaveAttribute('aria-pressed', 'true');
}

/** Reproduces `svg-02-drag-drop`: Settings menu showing SVG import option beside Sketch 1. */
export async function runSvg02Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await ctx.page.getByTestId('rail-settings').click();
  await expect(ctx.page.getByTestId('settings-import-svg')).toBeVisible();
}

/** Reproduces `svg-wider-01-import-dialog`: SVG import dialog opened for `logo-wider.svg`. */
export async function runSvgWider01Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await ctx.page.getByTestId('svg-open-input').setInputFiles('e2e/fixtures/logo-wider.svg');
  await expect(ctx.page.getByTestId('svg-import-dialog')).toBeVisible();
}

/** Reproduces `svg-wider-02-import-report`: SVG import report card after importing `logo-wider.svg`. */
export async function runSvgWider02Scenario(ctx: FrameScenarioContext): Promise<void> {
  await runSvgWider01Scenario(ctx);
  await ctx.page.getByTestId('svg-import-apply').click();
  await expect(ctx.page.getByTestId('svg-import-report')).toBeVisible();
}

/** Reproduces `svg-wider-03-export-dialog`: wider SVG export dialog open from Settings. */
export async function runSvgWider03Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await drawCenteredRect(ctx.page, ctx.driver);
  await ctx.page.getByTestId('rail-settings').click();
  await ctx.page.getByTestId('settings-export-svg').click();
  await expect(ctx.page.getByTestId('svg-export-dialog')).toBeVisible();
}
