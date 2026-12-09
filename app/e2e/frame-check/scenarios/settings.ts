import { expect, type Page } from '@playwright/test';
import type { FrameScenarioContext } from '../registry.ts';
import { extrudeCenteredBox } from './scenarioHelpers.ts';

async function enableStorageDiagnosticsFlag(page: Page): Promise<void> {
  const url = new URL(page.url());
  if (url.searchParams.get('flag-storageDiagnosticsPanel') === '1') {
    return;
  }
  url.searchParams.set('flag-storageDiagnosticsPanel', '1');
  await page.goto(url.toString());
  await page.getByTestId('test-harness-state').waitFor({ state: 'attached', timeout: 30_000 });
}

/** Reproduces `set-01-menu`: right-rail Settings menu open over a Part solid. */
export async function runSet01MenuScenario(ctx: FrameScenarioContext): Promise<void> {
  await enableStorageDiagnosticsFlag(ctx.page);
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.page.getByTestId('rail-settings').click();
  await expect(ctx.page.getByTestId('settings-menu')).toBeVisible();
  await expect(ctx.page.getByTestId('settings-storage-diagnostics')).toBeVisible();
}

/** Reproduces `set-02-storage-and-diagnostics`: Storage & diagnostics modal over Part solid. */
export async function runSet02StorageDiagnosticsScenario(ctx: FrameScenarioContext): Promise<void> {
  await enableStorageDiagnosticsFlag(ctx.page);
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.page.getByTestId('rail-settings').click();
  await ctx.page.getByTestId('settings-storage-diagnostics').click();
  await expect(ctx.page.getByTestId('storage-diagnostics-modal')).toBeVisible();
}

/** Reproduces `set-03-about-and-update`: About 3DAnywhere dialog paired with Update available prompt. */
export async function runSet03AboutAndUpdateScenario(ctx: FrameScenarioContext): Promise<void> {
  await extrudeCenteredBox(ctx.page, ctx.harness, ctx.driver);
  await ctx.page.getByTestId('rail-settings').click();
  await ctx.page.getByTestId('settings-about').click();
  await expect(ctx.page.getByTestId('about-dialog')).toBeVisible();
  await ctx.harness.simulateUpdate(true);
  await expect(ctx.page.getByTestId('update-prompt')).toBeVisible();
}
