import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import { extrudeCenteredBox } from './scenarioHelpers.ts';

/** Reproduces `viewport-02-after`: extruded solid box in the Part mode 3D viewport. */
export async function runViewport02AfterScenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
}

/** Reproduces `view-sync-01-persp`: Part mode solid in Perspective projection. */
export async function runViewSync01PerspScenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await expect(ctx.page.getByTestId('view-cube-persp')).toHaveAttribute('aria-pressed', 'true');
}

/** Reproduces `view-sync-02-ortho`: Part mode solid toggled to Orthographic projection. */
export async function runViewSync02OrthoScenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.page.getByTestId('view-cube-ortho').click();
  await expect(ctx.page.getByTestId('view-cube-ortho')).toHaveAttribute('aria-pressed', 'true');
}

/** Reproduces `view-sync-03-cube-drag`: Part mode solid after dragging the view cube. */
export async function runViewSync03CubeDragScenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  const cube = await ctx.page.getByTestId('view-cube').boundingBox();
  if (cube) {
    const startX = cube.x + cube.width / 2;
    const startY = cube.y + cube.height / 2;
    await ctx.page.mouse.move(startX, startY);
    await ctx.page.mouse.down();
    await ctx.page.mouse.move(startX - 45, startY + 25, { steps: 6 });
    await ctx.page.mouse.up();
  }
}

/** Reproduces `move-gizmo-01-drag-axis-snap`: solid selected with 3D Move gizmo open. */
export async function runMoveGizmo01DragAxisSnapScenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  const canvas = await ctx.page.getByTestId('world-view-canvas').boundingBox();
  if (canvas) {
    await ctx.page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  }
  await ctx.page.keyboard.press('g');
  await expect(ctx.page.getByTestId('move-panel')).toBeVisible();
  await expect(ctx.page.getByTestId('move-gizmo-layer')).toBeVisible();
}

/** Reproduces `spb-06-move-widget-plane-unlock-origin`: Sketch Move gizmo visible on G / Move. */
export async function runSpb06MoveWidgetScenario(ctx: FrameScenarioContext): Promise<void> {
  await ctx.harness.reset({ deterministicIds: true, withActiveSketch: true });
  await ctx.page.getByTestId('rail-tool-sketch.rect').click();
  await ctx.driver.tap({ dx: -80, dy: -60 });
  await ctx.driver.tap({ dx: 80, dy: 60 });
  await ctx.page.getByTestId('tool-popup-apply').click();
  await ctx.page.getByTestId('rail-select').click();
  await ctx.page.keyboard.press('g');
  await expect(ctx.page.getByTestId('move-panel')).toBeVisible();
  await expect(ctx.page.getByTestId('move-gizmo-layer')).toBeVisible();
}

/** Reproduces `move-gizmo-02-plane-numeric`: 3D Move gizmo open with X numeric input active. */
export async function runMoveGizmo02PlaneNumericScenario(ctx: FrameScenarioContext): Promise<void> {
  await runMoveGizmo01DragAxisSnapScenario(ctx);
  await ctx.page.getByTestId('move-x').click();
  await expect(ctx.page.getByTestId('move-x-input')).toBeVisible();
}

/** Reproduces `view-cube-01-rotate-lock`: view cube top face locked with fan controls visible. */
export async function runViewCube01RotateLockScenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.page.getByTestId('view-cube-face-top').click();
  await expect(ctx.page.getByTestId('view-cube')).toBeVisible();
}
