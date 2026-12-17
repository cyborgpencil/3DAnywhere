import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import { extrudeCenteredBox, resetSketchScene } from './scenarioHelpers.ts';
import { pickSelectMode } from '../../drivers/selectOptions';

async function addPrimitiveInMeshMode(
  ctx: FrameScenarioContext,
  kind: 'cube' | 'sphere',
  sizeMm?: string,
): Promise<void> {
  await ctx.page.getByTestId('rail-mesh-add').click();
  await expect(ctx.page.getByTestId('mesh-add-panel')).toBeVisible();
  await ctx.page.getByTestId(`mesh-add-${kind}`).click();
  if (sizeMm) {
    await ctx.page.getByTestId('mesh-add-size').fill(sizeMm);
  }
  await ctx.page.getByTestId('mesh-add-ok').click();
  await expect(ctx.page.getByTestId('mesh-add-panel')).toHaveCount(0);
}

/** Reproduces `mesh-mode-01-mode-switch`: Mesh Mode empty state with dimmed/locked solid. */
export async function runMeshMode01Scenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.page.keyboard.press('Alt+3');
  await expect(ctx.page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'mesh');
  await expect(ctx.page.getByTestId('mesh-empty-card')).toBeVisible();
  await expect(ctx.page.getByTestId('mesh-empty-convert')).toBeVisible();
}

/** Reproduces `mesh-mode-05-tools-add-primitive`: Mesh rail + Add Sphere menu open. */
export async function runMeshMode05Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await ctx.page.keyboard.press('Alt+3');
  await expect(ctx.page.getByTestId('mesh-empty-card')).toBeVisible();
  await ctx.page.getByTestId('mesh-empty-add').click();
  await expect(ctx.page.getByTestId('mesh-add-panel')).toBeVisible();
  await ctx.page.getByTestId('mesh-add-sphere').click();
  await ctx.page.getByTestId('mesh-add-size').fill('36');
}

/** Reproduces `mesh-mode-06-extrude-face-in-progress`: Mesh cube with Extrude panel + orange handle. */
export async function runMeshMode06Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await ctx.page.keyboard.press('Alt+3');
  await addPrimitiveInMeshMode(ctx, 'cube', '24');
  await pickSelectMode(ctx.page, 'face');
  const box = await ctx.page.getByTestId('world-view-canvas').boundingBox();
  if (box) {
    await ctx.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  const extrudeBtn = ctx.page.getByTestId('rail-mesh-extrude');
  if (!(await extrudeBtn.isEnabled())) {
    await ctx.page.keyboard.press('Control+a');
  }
  await expect(extrudeBtn).toBeEnabled();
  await extrudeBtn.click();
  await expect(ctx.page.getByTestId('mesh-extrude-panel')).toBeVisible();
}

/** Reproduces `mesh-mode-08-boolean-panel`: Two mesh bodies with Boolean Subtract panel open. */
export async function runMeshMode08Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await ctx.page.keyboard.press('Alt+3');
  await addPrimitiveInMeshMode(ctx, 'cube', '28');
  await addPrimitiveInMeshMode(ctx, 'sphere', '22');
  const boolBtn = ctx.page.getByTestId('rail-mesh-boolean');
  await expect(boolBtn).toBeEnabled();
  await boolBtn.click();
  await expect(ctx.page.getByTestId('mesh-boolean-panel')).toBeVisible();
}
