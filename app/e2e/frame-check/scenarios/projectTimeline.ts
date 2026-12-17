import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import {
  drawCenteredRect,
  drawOpenLine,
  extrudeCenteredBox,
  resetSketchScene,
  switchToPartAndWaitKernel,
} from './scenarioHelpers.ts';
import { expectSelectMode, pickSelectMode } from '../../drivers/selectOptions';

/** Reproduces `project-files-01-files-menu`: opens the bottom Files menu over Sketch 1. */
export async function runProjectFiles01Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await drawCenteredRect(ctx.page, ctx.driver);
  await ctx.page.getByTestId('bottom-files').click();
  await expect(ctx.page.getByTestId('files-menu')).toBeVisible();
}

/** Reproduces `project-files-02-restore-and-import-rejected`: displays rejected import modal. */
export async function runProjectFiles02Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await ctx.harness.simulateError('corrupt-file', {
    fileName: 'corrupt-model.3da',
    message: 'This archive is missing project.json or is not a valid .3da file.',
  });
  await expect(ctx.page.getByTestId('corrupt-file-modal')).toBeVisible();
}

/** Reproduces `timeline-01-rollback-suppress-menu`: Features + timeline strip after extrude. */
export async function runTimeline01Scenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.page.getByTestId('rail-pull-left').click();
  await expect(ctx.page.getByTestId('timeline-strip')).toBeVisible();
}

/** Reproduces `selection-01-face-filter-hover`: Part mode box with Face selection filter active. */
export async function runSelection01Scenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await pickSelectMode(ctx.page, 'face');
  await expectSelectMode(ctx.page, 'face');
  const box = await ctx.page.getByTestId('world-view-canvas').boundingBox();
  if (box) {
    await ctx.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  }
}

/** Reproduces `selection-02-window-box`: Sketch 1 with multiple entities after window selection. */
export async function runSelection02Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await drawCenteredRect(ctx.page, ctx.driver);
  await ctx.page.getByTestId('rail-select').click();
  await ctx.driver.drag({ dx: -150, dy: -110 }, { dx: 150, dy: 110 }, 6);
  await expect
    .poll(async () => (await ctx.harness.readHarnessState()).sketchSelection?.entityIds.length ?? 0)
    .toBeGreaterThan(0);
}

/** Reproduces `extrude-01-closed-profile`: Extrude panel open over a closed 60 x 40 mm profile. */
export async function runExtrude01Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await drawCenteredRect(ctx.page, ctx.driver);
  await switchToPartAndWaitKernel(ctx.page, ctx.harness);
  await ctx.page.getByTestId('rail-part-extrude').click();
  await expect(ctx.page.getByTestId('extrude-panel')).toBeVisible();
}

/** Reproduces `extrude-02-open-sketch-thickness`: Extrude panel open over an open sketch line. */
export async function runExtrude02Scenario(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await drawOpenLine(ctx.page, ctx.driver);
  await switchToPartAndWaitKernel(ctx.page, ctx.harness);
  await ctx.page.getByTestId('rail-part-extrude').click();
  await expect(ctx.page.getByTestId('extrude-panel')).toBeVisible();
}
