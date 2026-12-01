import { expect, type Locator, type Page } from '@playwright/test';

/** Runs a v2 visual regression check on Linux CI only (baselines are Linux-owned). */
export async function expectV2Screenshot(
  page: Page,
  name: string,
  extraMasks: readonly Locator[] = [],
): Promise<void> {
  const host = globalThis as { readonly process?: { readonly platform?: string } };
  if (host.process?.platform !== 'linux') {
    return;
  }
  await expect(page).toHaveScreenshot(name, {
    animations: 'disabled',
    maxDiffPixelRatio: 0.01,
    // Hide the WebGL canvases instead of masking them: a full-window canvas mask would paint over the chrome.
    style: 'canvas { visibility: hidden !important; }',
    mask: [...extraMasks],
  });
}
