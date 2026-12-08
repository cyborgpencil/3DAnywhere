import { expect, test, type Page } from '@playwright/test';
import { gotoApp } from '../drivers';

/** Counts near-black and lit pixels in the middle of a full-page screenshot (decoded in the page). */
async function sampleCanvas(page: Page): Promise<{ black: number; lit: number; total: number }> {
  const png = await page.screenshot();
  return page.evaluate(async (b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2d context missing');
    ctx.drawImage(bmp, 0, 0);
    const x0 = Math.floor(bmp.width * 0.3);
    const y0 = Math.floor(bmp.height * 0.15);
    const w = Math.floor(bmp.width * 0.4);
    const h = Math.floor(bmp.height * 0.65);
    const data = ctx.getImageData(x0, y0, w, h).data;
    let black = 0;
    let lit = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      if (r < 9 && g < 9 && b < 9) black += 1;
      if (r > 70 || g > 70 || b > 70) lit += 1;
    }
    return { black, lit, total: w * h };
  }, png.toString('base64'));
}

test('CAM machine shapes are lit, not solid black (live bug)', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
  test.setTimeout(120_000);
  await gotoApp(page);
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-cam').click();
  await expect(page.getByTestId('status-pill')).toContainText('CAM', { timeout: 60_000 });
  await expect(page.getByTestId('selection-bar')).toHaveCount(0);
  await page.waitForTimeout(2500);
  const stats = await sampleCanvas(page);
  // The bed, plate, vise, spindle and tool fill a few percent of the middle of the view. Unlit
  // standard materials render (0, 0, 0): that would be well over 1% of the pixels.
  expect(stats.black / stats.total).toBeLessThan(0.005);
  expect(stats.lit).toBeGreaterThan(1500);
});
