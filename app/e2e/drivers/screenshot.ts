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
  // Hide the WebGL canvases instead of masking them: a mask over the full-window canvas would paint over the chrome.
  const hideCanvas = await page.addStyleTag({
    content: 'canvas { visibility: hidden !important; }',
  });
  try {
    await expect(page).toHaveScreenshot(name, {
      animations: 'disabled',
      maxDiffPixelRatio: 0.01,
      mask: [...extraMasks],
    });
  } finally {
    await hideCanvas.evaluate((node) => {
      node.parentNode?.removeChild(node);
    });
  }
}
