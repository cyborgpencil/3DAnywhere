import { expect, type Locator, type Page } from '@playwright/test';

async function setCanvasVisibility(page: Page, visibility: '' | 'hidden'): Promise<void> {
  await page.locator('canvas').evaluateAll((elements, value) => {
    for (const element of elements) {
      if (element instanceof HTMLElement) {
        element.style.visibility = value;
      }
    }
  }, visibility);
}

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
  // Hide the WebGL canvases (CSSOM, allowed by the app's CSP) instead of masking them:
  // a mask over the full-window canvas would paint over the chrome.
  await setCanvasVisibility(page, 'hidden');
  try {
    await expect(page).toHaveScreenshot(name, {
      animations: 'disabled',
      maxDiffPixelRatio: 0.01,
      mask: [...extraMasks],
    });
  } finally {
    await setCanvasVisibility(page, '');
  }
}
