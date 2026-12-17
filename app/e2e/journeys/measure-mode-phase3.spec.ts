import { deflateSync, crc32 } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { gotoApp, resolveAppEntryPath } from '../drivers';

function measureEntryPath(): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  return `${pathname || '/'}?${params.toString()}`;
}

function makeRectPng(width: number, height: number): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x += 1) {
      const inBox = x >= 100 && x < 700 && y >= 200 && y < 400;
      const v = inBox ? 55 : 225;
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

async function clickPhoto(page: Page, px: number, py: number): Promise<void> {
  const stage = page.getByTestId('measure-stage');
  const box = await stage.boundingBox();
  const scale = Number(await stage.getAttribute('data-view-scale'));
  const [ox = '0', oy = '0'] = ((await stage.getAttribute('data-origin')) ?? '0,0').split(',');
  if (!box) throw new Error('stage not visible');
  await page.mouse.click(box.x + Number(ox) + px * scale, box.y + Number(oy) + py * scale);
}

async function loadAndCalibrate(page: Page, name: string, knownMm: string): Promise<void> {
  await page.getByTestId('measure-file-input').setInputFiles({
    name,
    mimeType: 'image/png',
    buffer: makeRectPng(800, 600),
  });
  await page.getByTestId('measure-edge-snap').uncheck();
  await clickPhoto(page, 100, 500);
  await clickPhoto(page, 500, 500);
  await page.getByTestId('measure-known-mm').fill(knownMm);
  await page.getByTestId('measure-set-scale').click();
  await expect(page.getByTestId('measure-tool-p2p')).toBeEnabled();
}

test.use({ actionTimeout: 15_000 });

test.describe('Measure Mode Phase 3 journey', () => {
  test('desktop: auto-detect, multi-photo scale check, floor height, and hardware fallbacks', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: undefined });
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await gotoApp(page, measureEntryPath());
    await page.keyboard.press('Alt+9');
    await expect(page.getByTestId('measure-chrome')).toBeVisible();

    // Unavailable WebXR & Web Bluetooth fallbacks
    await page.getByTestId('measure-live-ar').click();
    await expect(page.getByTestId('measure-ar-fallback')).toBeVisible();
    await page.getByTestId('measure-laser-toggle').click();
    await expect(page.getByTestId('measure-laser-connect')).toBeDisabled();

    // Load & calibrate Photo A (0.25 mm/px)
    await loadAndCalibrate(page, 'photo-a.png', '100');

    // Auto rectangle & Auto contour
    await page.getByTestId('measure-auto-rect').click();
    await expect(page.getByTestId('measure-results')).toContainText('Auto rectangle');
    await expect(page.getByTestId('measure-results')).toContainText(/1(49|50)\.\d{2} mm/);
    await page.getByTestId('measure-auto-contour').click();
    await expect(page.getByTestId('measure-results')).toContainText('Auto contour');

    // Multi-photo scale check: measure 50 mm on Photo A, pin ref, switch to Photo B off by 10%
    await page.getByTestId('measure-tool-p2p').click();
    await clickPhoto(page, 100, 120);
    await clickPhoto(page, 300, 120);
    await page.getByTestId('measure-scale-check-toggle').click();
    await page.getByTestId('measure-scale-check-pin').click();
    await expect(page.getByTestId('measure-scale-check-ref')).toContainText('50.00 mm');

    await loadAndCalibrate(page, 'photo-b.png', '112');
    await page.getByTestId('measure-tool-p2p').click();
    await clickPhoto(page, 100, 120);
    await clickPhoto(page, 300, 120);
    await expect(page.getByTestId('measure-scale-check-result')).toContainText('Mismatch');

    await page.getByTestId('measure-recalibrate').click();
    await loadAndCalibrate(page, 'photo-b-fixed.png', '100');
    await page.getByTestId('measure-tool-p2p').click();
    await clickPhoto(page, 100, 120);
    await clickPhoto(page, 300, 120);
    await expect(page.getByTestId('measure-scale-check-result')).toContainText('Match');

    // Floor height (ref 100 mm = 100 px, target = 200 px at same floor Y)
    await page.getByTestId('measure-floor-height-toggle').click();
    await page.getByTestId('measure-floor-ref-mm').fill('100');
    await page.getByTestId('measure-floor-pick').click();
    await clickPhoto(page, 200, 500);
    await clickPhoto(page, 200, 400);
    await clickPhoto(page, 500, 500);
    await clickPhoto(page, 500, 300);
    await expect(page.getByTestId('measure-floor-result')).toContainText('200.00 mm');
    await page.getByTestId('measure-floor-send-param').click();
    await expect(page.getByTestId('measure-params-list')).toContainText('floor_height = 200.00 mm');

    expect(errors).toEqual([]);
  });

  test('desktop: mocked WebXR immersive-ar hit-test & Web Bluetooth laser meter flow', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse mocked hardware test.');
    await page.addInitScript(() => {
      let step = 0;
      const poses = [
        { x: 0, y: 0, z: -0.5 },
        { x: 0.095, y: 0, z: -0.5 },
      ];
      Object.defineProperty(navigator, 'xr', {
        configurable: true,
        value: {
          isSessionSupported: (m: string) => Promise.resolve(m === 'immersive-ar'),
          requestSession: () =>
            Promise.resolve({
              requestReferenceSpace: () => Promise.resolve({}),
              requestHitTestSource: () => Promise.resolve({ cancel: () => {} }),
              requestAnimationFrame: (cb: (t: number, f: unknown) => void) => {
                const p = poses[Math.min(step, poses.length - 1)] ?? poses[0];
                setTimeout(() => {
                  cb(16, {
                    getHitTestResults: () => [{ getPose: () => ({ transform: { position: p } }) }],
                  });
                }, 10);
                return 1;
              },
              cancelAnimationFrame: () => {},
              addEventListener: () => {},
              removeEventListener: () => {},
              end: () => Promise.resolve(),
            }),
        },
      });
      (window as unknown as { __advanceAr?: () => void }).__advanceAr = () => {
        step += 1;
      };

      let notifyCb: ((ev: unknown) => void) | null = null;
      Object.defineProperty(navigator, 'bluetooth', {
        configurable: true,
        value: {
          requestDevice: () =>
            Promise.resolve({
              name: 'SimLaser',
              gatt: {
                connected: true,
                connect: function () {
                  return Promise.resolve(this);
                },
                disconnect: () => {},
                getPrimaryServices: () =>
                  Promise.resolve([
                    {
                      getCharacteristics: () =>
                        Promise.resolve([
                          {
                            properties: { notify: true },
                            startNotifications: () => {
                              setTimeout(() => {
                                const bytes = new TextEncoder().encode('42.5 mm');
                                notifyCb?.({ target: { value: new DataView(bytes.buffer) } });
                              }, 20);
                              return Promise.resolve();
                            },
                            stopNotifications: () => Promise.resolve(),
                            addEventListener: (_t: string, fn: (ev: unknown) => void) => {
                              notifyCb = fn;
                            },
                            removeEventListener: () => {},
                          },
                        ]),
                    },
                  ]),
              },
            }),
        },
      });
    });

    await gotoApp(page, measureEntryPath());
    await page.keyboard.press('Alt+9');
    await expect(page.getByTestId('measure-chrome')).toBeVisible();

    await page.getByTestId('measure-live-ar').click();
    await expect(page.getByTestId('measure-ar-tap')).toBeEnabled();
    await page.getByTestId('measure-ar-tap').click();
    await page.evaluate(() => {
      (window as unknown as { __advanceAr: () => void }).__advanceAr();
    });
    await page.waitForTimeout(40);
    await page.getByTestId('measure-ar-tap').click();
    await expect(page.getByTestId('measure-ar-readings')).toContainText('95.0 mm');
    await page.getByTestId('measure-ar-send-param').click();
    await expect(page.getByTestId('measure-params-list')).toContainText('ar_span_1 = 95.00 mm');
    await page.getByTestId('measure-ar-stop').click();

    await page.getByTestId('measure-laser-toggle').click();
    await page.getByTestId('measure-laser-connect').click();
    await expect(page.getByTestId('measure-laser-reading')).toContainText('42.50 mm');
    await page.getByTestId('measure-file-input').setInputFiles({
      name: 'laser-ref.png',
      mimeType: 'image/png',
      buffer: makeRectPng(800, 600),
    });
    await page.getByTestId('measure-laser-use-scale').click();
    await expect(page.getByTestId('measure-known-mm')).toHaveValue('42.5');
    await page.getByTestId('measure-laser-send-param').click();
    await expect(page.getByTestId('measure-params-list')).toContainText('laser_1 = 42.50 mm');
  });

  test('inner screen: Phase 3 controls dock right of fold crease with >= 44 px targets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'desktop-mouse', 'Inner-screen layout check.');
    await gotoApp(page, measureEntryPath());
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-measure').click();
    await expect(page.getByTestId('measure-chrome')).toBeVisible();

    for (const id of [
      'measure-auto-rect',
      'measure-live-ar',
      'measure-scale-check-toggle',
      'measure-floor-height-toggle',
      'measure-laser-toggle',
    ]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box?.x ?? 0).toBeGreaterThanOrEqual(384);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });
});
