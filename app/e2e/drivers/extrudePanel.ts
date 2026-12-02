import { expect, type Page } from '@playwright/test';
import type { InputKind } from './types';

const OP_TO_TESTID: Readonly<Record<string, string>> = {
  '+': 'numpad-op-plus',
  '-': 'numpad-op-minus',
  '*': 'numpad-op-times',
  '/': 'numpad-op-divide',
};

/** Enters a numeric value or simple math expression via the app NumberPad and taps Done or Next. */
export async function typeOnNumberPad(
  page: Page,
  value: string | number,
  action: 'done' | 'next' | 'none' = 'done',
): Promise<void> {
  await expect(page.getByTestId('number-pad')).toBeVisible();
  const text = String(value).trim();
  for (const ch of text) {
    if (ch >= '0' && ch <= '9') {
      await page.getByTestId(`numpad-key-${ch}`).click();
    } else if (ch === '.') {
      await page.getByTestId('numpad-dot').click();
    } else if (OP_TO_TESTID[ch]) {
      await page.getByTestId(OP_TO_TESTID[ch]).click();
    } else {
      throw new Error(`Unsupported NumberPad character: ${ch}`);
    }
  }
  if (action === 'done') {
    await page.getByTestId('numpad-done').click();
    await expect(page.getByTestId('number-pad')).toHaveCount(0);
  } else if (action === 'next') {
    await page.getByTestId('numpad-next').click();
  }
}

/**
 * Enters a numeric value or math expression for an active field:
 * on desktop-mouse types with the hardware keyboard while keeping the NumberPad hidden;
 * on touch/pen uses the on-screen NumberPad buttons.
 */
export async function enterNumericValue(
  page: Page,
  inputKind: InputKind,
  value: string | number,
  action: 'done' | 'next' | 'apply' | 'none' = 'done',
): Promise<void> {
  if (inputKind === 'mouse') {
    await expect(page.getByTestId('number-pad')).toHaveCount(0);
    await page.keyboard.type(String(value).trim());
    if (action === 'done' || action === 'next') {
      await page.keyboard.press('Tab');
    } else if (action === 'apply') {
      await page.keyboard.press('Enter');
    }
    await expect(page.getByTestId('number-pad')).toHaveCount(0);
    return;
  }
  await typeOnNumberPad(page, value, action === 'apply' ? 'done' : action);
}

/** Sets Extrude Depth via keyboard (desktop) or NumberPad (touch/pen). */
export async function setExtrudeDepth(
  page: Page,
  value: string | number,
  inputKind: InputKind = 'touch',
): Promise<void> {
  await page.getByTestId('extrude-distance').click();
  await enterNumericValue(page, inputKind, value, 'done');
}

/** Sets open-sketch Extrude Thickness via keyboard (desktop) or NumberPad (touch/pen). */
export async function setExtrudeThickness(
  page: Page,
  value: string | number,
  inputKind: InputKind = 'touch',
): Promise<void> {
  await page.getByTestId('extrude-thickness').click();
  await enterNumericValue(page, inputKind, value, 'done');
}
