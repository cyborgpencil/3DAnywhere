import { expect, test } from '@playwright/test';

test('loads the built PWA app shell with graphite canvas and manifest', async ({
  page,
  request,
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

  await page.goto('/');
  await expect(page).toHaveTitle('3DAnywhere');

  const shell = page.getByTestId('app-shell');
  const canvas = page.getByTestId('app-canvas');
  await expect(shell).toBeVisible();
  await expect(canvas).toBeVisible();
  await expect(shell).toHaveCSS('background-color', 'rgb(27, 30, 33)');
  await expect(canvas).toHaveCSS('background-color', 'rgb(27, 30, 33)');
  await expect(canvas).toHaveCSS('touch-action', 'none');

  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  if (viewport && box) {
    expect(box.width).toBe(viewport.width);
    expect(box.height).toBe(viewport.height);
  }

  await expect(page.getByTestId('update-prompt')).toHaveCount(0);

  const manifestResponse = await request.get('/manifest.webmanifest');
  expect(manifestResponse.status()).toBe(200);
  const manifest = (await manifestResponse.json()) as {
    name?: string;
    display?: string;
    background_color?: string;
    theme_color?: string;
  };
  expect(manifest.name).toBe('3DAnywhere');
  expect(manifest.display).toBe('standalone');
  expect(manifest.background_color).toBe('#1b1e21');
  expect(manifest.theme_color).toBe('#1b1e21');

  const swResponse = await request.get('/sw.js');
  expect(swResponse.status()).toBe(200);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
