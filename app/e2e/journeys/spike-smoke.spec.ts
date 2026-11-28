import { expect, test } from '@playwright/test';

test('spike page loads cleanly with touch-friendly action buttons and pointer pad', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (error) => {
    pageErrors.push(error.message);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });

  await page.goto('/spike.html');
  await expect(page).toHaveTitle(/Phase 0 Spike/);

  const buttons = [
    page.getByTestId('spike-run-all'),
    page.getByTestId('spike-send-results'),
    page.getByTestId('spike-download-json'),
    page.getByTestId('spike-copy-json'),
    page.getByTestId('spike-clear-pointer'),
  ];

  for (const button of buttons) {
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.height).toBeGreaterThanOrEqual(56);
    }
  }

  await expect(page.getByTestId('spike-pointer-pad')).toBeVisible();
  await expect(page.getByTestId('spike-device-info')).toBeVisible();

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
