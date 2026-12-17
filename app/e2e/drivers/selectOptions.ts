import { expect, type Locator, type Page } from '@playwright/test';

/** Part-mode Select options that live in the click+hold menu on the rail Select button. */
export type SelectOptionMode = 'auto' | 'body' | 'vertex' | 'edge' | 'face';

const HOLD_MS = 520;

/**
 * Opens the Select click+hold menu (press and hold the rail Select button) so the Select options
 * (Auto, Body, Vertex, Edge, Face, X-ray, Multi) are on screen; a normal click never shows them.
 * Does nothing when the menu is already open.
 */
export async function openSelectOptions(page: Page): Promise<void> {
  if (await page.getByTestId('select-mode-auto').isVisible()) return;
  const button = page.getByTestId('rail-select');
  const box = await button.boundingBox();
  if (!box) throw new Error('rail-select box missing');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(HOLD_MS);
  await page.mouse.up();
  await expect(page.getByTestId('select-tool-popup')).toBeVisible();
}

/** Closes the Select menu with Escape (no-op when it is not open). */
export async function closeSelectOptions(page: Page): Promise<void> {
  if (await page.getByTestId('select-tool-popup').isVisible()) {
    await page.keyboard.press('Escape');
  }
  await expect(page.getByTestId('select-tool-popup')).toHaveCount(0);
}

/** Opens the Select menu and returns one option (`select-mode-*`, `select-xray`, `select-multi`). */
export async function selectOption(page: Page, testId: string): Promise<Locator> {
  await openSelectOptions(page);
  return page.getByTestId(testId);
}

/** Holds Select, picks one mode; the menu closes right away. */
export async function pickSelectMode(page: Page, mode: SelectOptionMode): Promise<void> {
  await openSelectOptions(page);
  await page.getByTestId(`select-mode-${mode}`).click();
  await expect(page.getByTestId('select-tool-popup')).toHaveCount(0);
}

/** Like `pickSelectMode`, but a no-op when the screen has no Select options (e.g. Sketch mode). */
export async function pickSelectModeIfShown(page: Page, mode: SelectOptionMode): Promise<void> {
  await openSelectOptions(page);
  const option = page.getByTestId(`select-mode-${mode}`);
  await option.waitFor({ state: 'visible', timeout: 2000 }).catch(() => undefined);
  if (await option.isVisible()) {
    await option.click();
    await expect(page.getByTestId('select-tool-popup')).toHaveCount(0);
    return;
  }
  await closeSelectOptions(page);
}

/** Opens the Select menu, asserts which mode is checked, then closes the menu again. */
export async function expectSelectMode(page: Page, mode: SelectOptionMode): Promise<void> {
  await openSelectOptions(page);
  await expect(page.getByTestId(`select-mode-${mode}`)).toHaveAttribute('aria-checked', 'true');
  await closeSelectOptions(page);
}
