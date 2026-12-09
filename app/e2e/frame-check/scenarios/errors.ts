import { expect } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import { extrudeCenteredBox } from './scenarioHelpers.ts';

/** Reproduces `err-01-rebuild-failed`: Features panel open + non-blocking rebuild failed banner. */
export async function runErr01RebuildFailedScenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.page.getByTestId('rail-pull-left').click();
  await expect(ctx.page.getByTestId('timeline-strip')).toBeVisible();
  await ctx.harness.simulateError('rebuild', {
    featureLabel: 'Fillet 1',
    message: 'Edge reference no longer exists.',
  });
  await expect(ctx.page.getByTestId('rebuild-failed-banner')).toBeVisible();
}

/** Reproduces `err-02-kernel-crash`: 3D engine stopped modal over Part mode solid. */
export async function runErr02KernelCrashScenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.harness.simulateError('kernel', {
    message:
      'The 3D geometry worker stopped responding while rebuilding Extrude 2 (out of memory or timeout).',
  });
  await expect(ctx.page.getByTestId('kernel-crash-modal')).toBeVisible();
}

/** Reproduces `err-03-storage-full`: Browser storage is full modal over Part mode solid. */
export async function runErr03StorageFullScenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.harness.simulateError('storage-full', {
    message: 'This browser has no space left for new snapshots or autosave writes.',
  });
  await expect(ctx.page.getByTestId('storage-full-banner')).toBeVisible();
}

/** Reproduces `err-04-file-corrupt-and-import-rejected`: Couldn't open file modal over Part solid. */
export async function runErr04CorruptFileScenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.harness.simulateError('corrupt-file', {
    fileName: 'damaged-part.3da',
    message:
      'This .3da file is damaged, missing project.json, or was saved by a newer app version.',
  });
  await expect(ctx.page.getByTestId('corrupt-file-modal')).toBeVisible();
}

/** Reproduces `err-05-diagnostics-share`: Diagnostics modal with canvas-only PNG & scrubbed log. */
export async function runErr05DiagnosticsShareScenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.harness.simulateError('rebuild', {
    featureLabel: 'Fillet 1',
    message: 'Fillet 1 edge ref missing (role=side:e3)',
  });
  await ctx.harness.simulateError('clear');
  await ctx.page.getByTestId('rail-settings').click();
  await ctx.page.getByTestId('settings-diagnostics').click();
  await expect(ctx.page.getByTestId('diagnostics-modal')).toBeVisible();
  await expect(ctx.page.getByTestId('diagnostics-screenshot')).toBeVisible();
}
