import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import { drawCenteredRect, resetSketchScene } from './scenarioHelpers.ts';

async function openProjectScreen(ctx: FrameScenarioContext): Promise<void> {
  await resetSketchScene(ctx.harness);
  await drawCenteredRect(ctx.page, ctx.driver);
  await ctx.page.getByTestId('bottom-files').click();
  await ctx.page.getByTestId('files-projects').click();
  await expect(ctx.page.getByTestId('project-screen')).toBeVisible();
  await expect(ctx.page.getByTestId('project-grid')).toHaveAttribute('aria-busy', 'false');
}

/** Reproduces `proj-03-list-desktop`: the Project Screen with the open project's card. */
export async function runProj03ListDesktopScenario(ctx: FrameScenarioContext): Promise<void> {
  await openProjectScreen(ctx);
}

/** Reproduces `proj-04-new-desktop`: the New project dialog over the list. */
export async function runProj04NewDesktopScenario(ctx: FrameScenarioContext): Promise<void> {
  await openProjectScreen(ctx);
  await ctx.page.getByTestId('project-new').click();
  await expect(ctx.page.getByTestId('new-project-dialog')).toBeVisible();
}

/** Reproduces `proj-05-delete-desktop`: the Delete project confirmation over the list. */
export async function runProj05DeleteDesktopScenario(ctx: FrameScenarioContext): Promise<void> {
  await openProjectScreen(ctx);
  await ctx.page.locator('[data-testid^="project-delete-"]').first().click();
  await expect(ctx.page.getByTestId('delete-project-dialog')).toBeVisible();
}
