import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath } from '../drivers';

const SHOT_DIR = process.env.PHOTO_TRACE_SHOT_DIR ?? '';

function photoTraceEntryPath(flagOverride?: boolean): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  if (flagOverride !== undefined) params.set('flag-photoTrace', flagOverride ? '1' : '0');
  return `${pathname || '/'}?${params.toString()}`;
}

/**
 * Builds an 800x600 RGB PNG depicting a 200x150 mm desk photo (`4 px/mm`) with uneven desk
 * illumination, a cast grey shadow, and a teal 100x50 mm bracket (`x=200..600`, `y=200..400`)
 * with a 20 mm circular hole (`r=40`).
 */
function makeMessyBracketPng(width: number, height: number): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x += 1) {
      const grad = (x / width) * 26 - 13;
      let r = 214 + grad;
      let g = 206 + grad;
      let b = 190 + grad;

      const inShadow = x >= 224 && x <= 624 && y >= 220 && y <= 420;
      if (inShadow) {
        r *= 0.68;
        g *= 0.68;
        b *= 0.68;
      }

      const inBracket = x >= 200 && x <= 600 && y >= 200 && y <= 400;
      const inHole = (x - 400) ** 2 + (y - 300) ** 2 <= 40 * 40;
      if (inBracket && !inHole) {
        r = 34;
        g = 112;
        b = 138;
      }
      row[1 + x * 3] = Math.max(0, Math.min(255, Math.round(r)));
      row[2 + x * 3] = Math.max(0, Math.min(255, Math.round(g)));
      row[3 + x * 3] = Math.max(0, Math.min(255, Math.round(b)));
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

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

async function clickPhotoPixel(page: Page, px: number, py: number): Promise<void> {
  const stage = page.getByTestId('photo-trace-stage');
  const box = await stage.boundingBox();
  const scale = Number(await stage.getAttribute('data-view-scale'));
  const [ox = '0', oy = '0'] = ((await stage.getAttribute('data-origin')) ?? '0,0').split(',');
  if (!box) throw new Error('photo-trace-stage not visible');
  await page.mouse.click(box.x + Number(ox) + px * scale, box.y + Number(oy) + py * scale);
}

async function openPhotoTraceFromDraw(page: Page): Promise<void> {
  await page.getByTestId('rail-draw-convert').click();
  await expect(page.getByTestId('draw-convert-photo-trace')).toBeVisible();
  await page.getByTestId('draw-convert-photo-trace').click();
  await expect(page.getByTestId('photo-trace-workspace')).toBeVisible();
}

test.use({ actionTimeout: 15_000 });

test.describe('Draw Mode Photo Trace (Phase 1 + Phase 2)', () => {
  test('enabled by default and hidden only when ?flag-photoTrace=0 opt-out is set', async ({
    page,
  }) => {
    await gotoApp(page, photoTraceEntryPath());
    await page.getByTestId('rail-draw-convert').click();
    await expect(page.getByTestId('draw-convert-trace')).toBeVisible();
    await expect(page.getByTestId('draw-convert-photo-trace')).toBeVisible();

    await gotoApp(page, photoTraceEntryPath(false));
    await page.getByTestId('rail-draw-convert').click();
    await expect(page.getByTestId('draw-convert-trace')).toBeVisible();
    await expect(page.getByTestId('draw-convert-photo-trace')).toHaveCount(0);
  });

  test('desktop: 4-corner calibrate + parallax Z-offset, opt-in AI outline pack, CAD curve fitting, 1:1 SVG, and true CAD Draw entities', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await gotoApp(page, photoTraceEntryPath());
    const client = createHarnessClient(page);
    await openPhotoTraceFromDraw(page);
    await expect(page.getByTestId('photo-trace-empty')).toBeVisible();
    await expect(page.getByTestId('photo-trace-rectify-btn')).toBeDisabled();

    // Printable calibration sheet download check.
    const sheetDownloadPromise = page.waitForEvent('download');
    await page.getByTestId('photo-trace-print-sheet-btn').click();
    const sheetDownload = await sheetDownloadPromise;
    expect(sheetDownload.suggestedFilename()).toContain('3da-photo-trace-sheet-');

    await page.getByTestId('photo-trace-file-input').setInputFiles({
      name: 'messy-bracket.png',
      mimeType: 'image/png',
      buffer: makeMessyBracketPng(800, 600),
    });
    await expect(page.getByTestId('photo-trace-status')).toContainText('messy-bracket.png');

    await page.getByTestId('photo-trace-method-quad').click();
    await page.getByTestId('photo-trace-preset-select').selectOption('custom');
    await page.getByTestId('photo-trace-custom-w').fill('200');
    await page.getByTestId('photo-trace-custom-h').fill('150');

    // Configure Parallax Z-offset (20 mm raised face @ 400 mm camera height = 0.950x scale).
    await page.getByTestId('photo-trace-z-offset').fill('20');
    await page.getByTestId('photo-trace-cam-height').fill('400');
    await expect(page.getByTestId('photo-trace-parallax-readout')).toContainText('0.950x');

    await clickPhotoPixel(page, 0, 0);
    await clickPhotoPixel(page, 800, 0);
    await clickPhotoPixel(page, 800, 600);
    await clickPhotoPixel(page, 0, 600);

    await expect(page.getByTestId('photo-trace-scale-readout')).toContainText(
      /Scale:\s*0\.25\d{2}\s*mm\/px/,
    );
    await expect(page.getByTestId('photo-trace-rectify-btn')).toBeEnabled();
    await saveShot(page, 'photo-trace-live-01-calibrate.png');

    await page.getByTestId('photo-trace-rectify-btn').click();

    // Opt-in AI foreground model pack download & Cache Storage offline activation.
    await page.getByTestId('photo-trace-ai-download-btn').click();
    await expect(page.getByTestId('photo-trace-ai-status')).toContainText('Cached offline');
    await expect(page.getByTestId('photo-trace-ai-toggle')).toBeChecked();

    // Messy shadowed tabletop photo yields 1 outer loop + 1 hole fitted as 1 true circle + lines.
    await expect(page.getByTestId('photo-trace-summary')).toContainText('1 out, 1 in');
    await expect(page.getByTestId('photo-trace-primitives-summary')).toContainText('1 circles');
    await saveShot(page, 'photo-trace-live-02-trace.png');

    // Toggle Polyline mode and back to CAD curves.
    await page.getByTestId('photo-trace-fit-polyline').click();
    await expect(page.getByTestId('photo-trace-primitives-summary')).toContainText('0 circles');
    await page.getByTestId('photo-trace-fit-cad').click();
    await expect(page.getByTestId('photo-trace-primitives-summary')).toContainText('1 circles');

    // Verify 1:1 mm SVG export emits native <circle>.
    const svgDownloadPromise = page.waitForEvent('download');
    await page.getByTestId('photo-trace-export-svg-btn').click();
    const svgDownload = await svgDownloadPromise;
    expect(svgDownload.suggestedFilename()).toBe('photo-trace-1to1.svg');
    const svgPath = await svgDownload.path();
    if (svgPath) {
      const svgText = readFileSync(svgPath, 'utf8');
      expect(svgText).toContain('width="200mm" height="150mm"');
      expect(svgText).toContain('<circle cx=');
    }

    // Apply CAD entities into active Draw sketch and verify parallax-scaled 19 mm true circle hole.
    await page.getByTestId('photo-trace-apply-draw-btn').click();
    await expect(page.getByTestId('photo-trace-workspace')).toHaveCount(0);

    const doc = await client.readDocument();
    const activeSkId = doc.activeSketchId;
    expect(activeSkId).toBeTruthy();
    const sk = activeSkId ? doc.nodes[activeSkId] : undefined;
    expect(sk?.kind).toBe('sketch');
    if (sk?.kind === 'sketch') {
      const entities = Object.values(sk.entities);
      const circles = entities.filter((e) => e.kind === 'circle');
      expect(circles).toHaveLength(1);
      const c = circles[0];
      if (c?.kind === 'circle') expect(Math.abs(c.diameterMm - 19)).toBeLessThan(1.5);
      expect(entities.some((e) => e.kind === 'line')).toBe(true);
    }

    expect(errors).toEqual([]);
  });

  test('inner screen: panel docks right of fold crease with >=44px touch targets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'desktop-mouse', 'Inner-screen layout check.');
    await gotoApp(page, photoTraceEntryPath());
    await openPhotoTraceFromDraw(page);

    const panelBox = await page.getByTestId('photo-trace-panel').boundingBox();
    expect(panelBox?.x ?? 0).toBeGreaterThanOrEqual(384);

    const openBtnBox = await page.getByTestId('photo-trace-open-btn').boundingBox();
    expect(openBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    const zOffsetBox = await page.getByTestId('photo-trace-z-offset').boundingBox();
    expect(zOffsetBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'photo-trace-live-03-inner.png');
  });
});
