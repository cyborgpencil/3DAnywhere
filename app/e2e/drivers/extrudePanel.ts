import { expect, type Page } from '@playwright/test';

const OP_TO_TESTID: Readonly<Record<string, string>> = {
  '+': 'numpad-op-plus',
  '-': 'numpad-op-minus',
  '*': 'numpad-op-times',
  '/': 'numpad-op-divide',
};

/** Enters a numeric value or simple math expression via the app NumberPad and taps Done. */
export async function typeOnNumberPad(page: Page, value: string | number): Promise<void> {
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
  await page.getByTestId('numpad-done').click();
  await expect(page.getByTestId('number-pad')).toHaveCount(0);
}

/** Sets Extrude Depth through the app NumberPad. */
export async function setExtrudeDepth(page: Page, value: string | number): Promise<void> {
  await page.getByTestId('extrude-distance').click();
  await typeOnNumberPad(page, value);
}

/** Sets open-sketch Extrude Thickness through the app NumberPad. */
export async function setExtrudeThickness(page: Page, value: string | number): Promise<void> {
  await page.getByTestId('extrude-thickness').click();
  await typeOnNumberPad(page, value);
}
