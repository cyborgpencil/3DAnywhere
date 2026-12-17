import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { gotoApp, resolveAppEntryPath } from '../drivers';

const SHOT_DIR = process.env.MEASURE_SHOT_DIR ?? '';

function measureEntryPath(override?: boolean): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  if (override !== undefined) params.set('flag-measureMode', override ? '1' : '0');
  return `${pathname || '/'}?${params.toString()}`;
}

/** Builds a small RGB PNG: light grey background with a dark bracket outline and two holes. */
function makeBracketPng(width: number, height: number): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x += 1) {
      const inBracket = x > 100 && x < 700 && y > 200 && y < 400;
      const hole1 = (x - 220) ** 2 + (y - 300) ** 2 < 40 * 40;
      const hole2 = (x - 580) ** 2 + (y - 300) ** 2 < 40 * 40;
      const v = inBracket && !hole1 && !hole2 ? 70 : 215;
      row[1 + x * 3] = v;
      row[2 + x * 3] = v;
      row[3 + x * 3] = v;
    }
    rows.push(row);
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

/** Clicks a photo pixel (the stage publishes its fit scale and where photo (0,0) sits). */
async function clickPhoto(page: Page, px: number, py: number): Promise<void> {
  const stage = page.getByTestId('measure-stage');
  const box = await stage.boundingBox();
  const scale = Number(await stage.getAttribute('data-view-scale'));
  const [ox = '0', oy = '0'] = ((await stage.getAttribute('data-origin')) ?? '0,0').split(',');
  if (!box) throw new Error('stage not visible');
  await page.mouse.click(box.x + Number(ox) + px * scale, box.y + Number(oy) + py * scale);
}

async function openMeasure(page: Page): Promise<void> {
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-measure').click();
  await expect(page.getByTestId('measure-chrome')).toBeVisible();
}

test.use({ actionTimeout: 15_000 });

test.describe('Measure Mode journey', () => {
  test('enabled by default (Alt+9) and can be opted out with ?flag-measureMode=0', async ({
    page,
  }) => {
    await gotoApp(page, measureEntryPath());
    await page.getByTestId('mode-dropdown').click();
    await expect(page.getByTestId('mode-measure')).toBeVisible();

    await gotoApp(page, measureEntryPath(false));
    await page.getByTestId('mode-dropdown').click();
    await expect(page.getByTestId('mode-part')).toBeVisible();
    await expect(page.getByTestId('mode-measure')).toHaveCount(0);
  });

  test('desktop: Alt+9 opens Measure, calibrates, measures Phase 1 & 2 tools, adjusts parallax, exports, saves set, and bridges to Params & Draw', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await gotoApp(page, measureEntryPath());
    await page.keyboard.press('Alt+9');
    await expect(page.getByTestId('measure-chrome')).toBeVisible();
    await expect(page.getByTestId('measure-empty')).toBeVisible();
    await expect(page.getByTestId('rail-measure-camera')).toBeVisible();
    await expect(page.getByTestId('rail-measure-p2p')).toBeDisabled();

    await page.getByTestId('measure-file-input').setInputFiles({
      name: 'bracket.png',
      mimeType: 'image/png',
      buffer: makeBracketPng(800, 600),
    });
    await expect(page.getByTestId('measure-panel')).toContainText('bracket.png');
    await shot(page, 'measure-01-desktop-calibrate.png');

    await page.getByTestId('measure-edge-snap').uncheck();
    await clickPhoto(page, 100, 500);
    await clickPhoto(page, 500, 500);
    await page.getByTestId('measure-known-mm').fill('100');
    await page.getByTestId('measure-set-scale').click();
    await expect(page.getByTestId('measure-scale')).toContainText('0.2500 mm/px');
    await expect(page.getByTestId('rail-measure-p2p')).toBeEnabled();

    // Distance & parallax Z-offset check
    await page.getByTestId('measure-tool-p2p').click();
    await clickPhoto(page, 100, 120);
    await clickPhoto(page, 300, 120);
    await expect(page.getByTestId('measure-metric-value').first()).toHaveText('50.00 mm');

    await page.getByTestId('measure-parallax-z').fill('30');
    await expect(page.getByTestId('measure-metric-value').first()).toHaveText('45.00 mm');
    await page.getByTestId('measure-parallax-z').fill('0');
    await expect(page.getByTestId('measure-metric-value').first()).toHaveText('50.00 mm');

    // Send to Params
    await page.getByTestId('measure-param-name').first().fill('bracket_width');
    await page.getByTestId('measure-send-param').first().click();
    await expect(page.getByTestId('measure-params-list')).toContainText('bracket_width = 50.00 mm');

    // Area polygon tool
    await page.getByTestId('measure-tool-area').click();
    await clickPhoto(page, 100, 200);
    await clickPhoto(page, 300, 200);
    await clickPhoto(page, 300, 320);
    await clickPhoto(page, 100, 320);
    await page.getByTestId('measure-finish').click();
    await expect(page.getByTestId('measure-results')).toContainText('1500.00 mm²');

    // Count tool
    await page.getByTestId('measure-tool-count').click();
    await clickPhoto(page, 220, 300);
    await clickPhoto(page, 580, 300);
    await page.getByTestId('measure-finish').click();
    await expect(page.getByTestId('measure-results')).toContainText('Count');

    // Note callout tool
    await page.getByTestId('measure-tool-note').click();
    await page.getByTestId('measure-note-input').fill('Mount tab');
    await clickPhoto(page, 400, 300);
    await clickPhoto(page, 460, 240);
    await expect(page.getByTestId('measure-results')).toContainText('Mount tab');

    // Save set, clear, and reload it
    await page.getByTestId('measure-set-name').fill('Bracket P2');
    await page.getByTestId('measure-save-set').click();
    await expect(page.getByTestId('measure-saved-set-row')).toHaveCount(1);
    await page.getByTestId('measure-clear').click();
    await expect(page.getByTestId('measure-result-row')).toHaveCount(0);
    await page.getByTestId('measure-load-set').first().click();
    await expect(page.getByTestId('measure-result-row')).toHaveCount(4);

    // Export menu (CSV & JSON)
    await page.getByTestId('measure-export').click();
    await page.getByTestId('measure-export-csv').click();
    await page.getByTestId('measure-export').click();
    await page.getByTestId('measure-export-json').click();

    await page.getByTestId('measure-unit-frac').click();
    await expect(page.getByTestId('measure-metric-value').first()).toHaveText('1 31/32 in');
    await shot(page, 'measure-02-desktop-measure.png');

    // Mode round-trip preserves state
    await page.keyboard.press('Alt+2');
    await expect(page.getByTestId('measure-chrome')).toHaveCount(0);
    await page.keyboard.press('Alt+9');
    await expect(page.getByTestId('measure-result-row')).toHaveCount(4);

    // Send to Draw places 1:1 underlay & switches out of Measure into Draw Mode
    await page.getByTestId('measure-send-draw').click();
    await expect(page.getByTestId('measure-chrome')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('inner screen: panels dock right of the fold crease with >= 44 px targets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'desktop-mouse', 'Inner-screen layout check.');
    await gotoApp(page, measureEntryPath());
    await openMeasure(page);
    const panel = await page.getByTestId('measure-panel').boundingBox();
    expect(panel?.x ?? 0).toBeGreaterThanOrEqual(384);
    const camBtn = await page.getByTestId('measure-camera').boundingBox();
    expect(camBtn?.height ?? 0).toBeGreaterThanOrEqual(44);
    await shot(page, 'measure-03-inner-calibrate.png');
  });
});
