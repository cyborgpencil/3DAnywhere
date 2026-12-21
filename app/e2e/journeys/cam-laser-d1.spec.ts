import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { gotoApp } from '../drivers';

const SHOT_DIR = process.env.XTOOL_DETECT_SHOTS_DIR ?? '';

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

test.describe('Q-089 xTool D1 Pro CAM Laser Mode', () => {
  test('generates laser toolpath, simulates burn from G-code, enforces safety & exports tmp.gcode on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop flow covers 1280x720 Laser tabs');

    await gotoApp(page);
    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');

    await page.getByTestId('rail-cam-laser').click();
    await expect(page.getByTestId('cam-laser-panel')).toBeVisible();
    await expect(page.getByTestId('cam-laser-machine')).toHaveValue('xtool-d1-pro');

    await page.getByTestId('cam-laser-generate-btn').click();
    await expect(page.getByTestId('cam-laser-gen-summary')).toContainText('Holes first', {
      timeout: 25_000,
    });

    await page.getByTestId('cam-laser-tab-simulate').click();
    await expect(page.getByTestId('cam-laser-burn-canvas')).toBeVisible();
    await expect(page.getByTestId('cam-laser-sim-stats')).toContainText('Burn ', {
      timeout: 25_000,
    });
    await page.getByTestId('cam-laser-sim-btn').click();
    await expect(page.getByTestId('cam-laser-sim-stats')).toContainText('Peak 85%');

    await page.getByTestId('cam-laser-tab-connect').click();
    await expect(page.getByTestId('cam-laser-connect-panel')).toBeVisible();
    await expect(page.getByTestId('cam-laser-status-banner')).toContainText('Unchecked');
    await expect(page.getByTestId('cam-laser-status-banner')).not.toContainText('ok:IDLE');
    await expect(page.getByTestId('cam-laser-detect-readonly-note')).toContainText(
      'never sends motion, homing, framing, or laser-fire commands',
    );
    await expect(page.getByTestId('cam-laser-direct-gated-note')).toBeVisible();
    await expect(page.getByTestId('cam-laser-wifi-upload-btn')).toBeDisabled();
    await expect(page.getByTestId('cam-laser-usb-send-btn')).toBeDisabled();
    await expect(page.getByTestId('cam-laser-download-tmp-btn')).toBeEnabled();
    await saveShot(page, 'app-xtool-detect-usb-desktop-idle.png');

    await page.getByTestId('cam-laser-hold-btn').click();
    await expect(page.getByTestId('cam-laser-status-banner')).toContainText('ok:PAUSING');
    await page.getByTestId('cam-laser-stop-btn').click();
    await expect(page.getByTestId('cam-laser-status-banner')).toContainText('WORK_STOPPED');
  });

  test('runs read-only Detect D1 (USB) over mocked Web Serial without camDirectSend', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop Chrome/Edge Web Serial check');

    await page.addInitScript(() => {
      const log: {
        filters: unknown;
        openOpts: unknown;
        signals: unknown;
        writes: string[];
        closed: number;
      } = { filters: null, openOpts: null, signals: null, writes: [], closed: 0 };
      (window as unknown as { __xtoolMockLog: typeof log }).__xtoolMockLog = log;
      Object.defineProperty(navigator, 'serial', {
        configurable: true,
        value: {
          requestPort: (opts?: { filters?: unknown }) => {
            log.filters = opts?.filters ?? null;
            const enc = new TextEncoder();
            const readable = new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(enc.encode('ok [xTool D1Pro:ver 40.31.006.01 B2]\r\n'));
              },
            });
            const writable = new WritableStream<Uint8Array>({
              write(chunk) {
                log.writes.push(new TextDecoder().decode(chunk));
              },
            });
            return Promise.resolve({
              open: (openOpts: unknown) => {
                log.openOpts = openOpts;
                return Promise.resolve();
              },
              setSignals: (signals: unknown) => {
                log.signals = signals;
                return Promise.resolve();
              },
              close: () => {
                log.closed += 1;
                return Promise.resolve();
              },
              readable,
              writable,
              getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }),
            });
          },
        },
      });
    });

    await gotoApp(page);
    await page.keyboard.press('Alt+6');
    await page.getByTestId('rail-cam-laser').click();
    await page.getByTestId('cam-laser-tab-connect').click();

    await expect(page.getByTestId('cam-laser-status-banner')).toContainText('Unchecked');
    const detectBtn = page.getByTestId('cam-laser-detect-usb-btn');
    await expect(detectBtn).toBeEnabled();
    await expect(page.getByTestId('cam-laser-usb-send-btn')).toBeDisabled();

    await detectBtn.click();
    await expect(page.getByTestId('cam-laser-detect-status')).toHaveAttribute(
      'data-detect-status',
      'detected',
    );
    await expect(page.getByTestId('cam-laser-detect-greeting')).toContainText(
      'ok [xTool D1Pro:ver 40.31.006.01 B2]',
    );
    await expect(page.getByTestId('cam-laser-status-banner')).toContainText('ok:IDLE');
    await saveShot(page, 'app-xtool-detect-usb-desktop-detected.png');

    const log = await page.evaluate(
      () =>
        (
          window as unknown as {
            __xtoolMockLog: {
              filters: Array<{ usbVendorId: number; usbProductId: number }>;
              openOpts: { baudRate: number };
              signals: { dataTerminalReady: boolean };
              writes: string[];
              closed: number;
            };
          }
        ).__xtoolMockLog,
    );
    expect(log.filters).toEqual([{ usbVendorId: 0x1a86, usbProductId: 0x7523 }]);
    expect(log.openOpts.baudRate).toBe(230400);
    expect(log.signals.dataTerminalReady).toBe(true);
    expect(log.writes).toEqual([]);
    expect(log.closed).toBe(1);
  });

  test('shows port-busy XCS/LightBurn hint and unsupported browser Android note', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop error & unsupported states');

    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'serial', {
        configurable: true,
        value: {
          requestPort: () =>
            Promise.resolve({
              open: () =>
                Promise.reject(
                  Object.assign(new Error('Failed to open serial port'), { name: 'NetworkError' }),
                ),
              close: () => Promise.resolve(),
              readable: null,
              writable: null,
            }),
        },
      });
    });

    await gotoApp(page);
    await page.keyboard.press('Alt+6');
    await page.getByTestId('rail-cam-laser').click();
    await page.getByTestId('cam-laser-tab-connect').click();
    await page.getByTestId('cam-laser-detect-usb-btn').click();
    await expect(page.getByTestId('cam-laser-detect-status')).toHaveAttribute(
      'data-detect-status',
      'port-busy',
    );
    await expect(page.getByTestId('cam-laser-detect-hint')).toContainText('LightBurn');
    await saveShot(page, 'app-xtool-detect-usb-desktop-busy.png');
  });

  test('shows unsupported browser note when navigator.serial is absent', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop unsupported browser fallback');

    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'serial', { configurable: true, value: undefined });
    });

    await gotoApp(page);
    await page.keyboard.press('Alt+6');
    await page.getByTestId('rail-cam-laser').click();
    await page.getByTestId('cam-laser-tab-connect').click();
    await expect(page.getByTestId('cam-laser-detect-usb-btn')).toBeDisabled();
    await expect(page.getByTestId('cam-laser-detect-status')).toHaveAttribute(
      'data-detect-status',
      'unsupported',
    );
    await expect(page.getByTestId('cam-laser-detect-hint')).toContainText('Android Chrome');
    await saveShot(page, 'app-xtool-detect-usb-desktop-unsupported.png');
  });

  test('keeps Laser panel clear of inner-screen crease with >=44px touch targets', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'inner-screen-touch',
      'Inner-screen check validates 752x835 touch layout',
    );

    await gotoApp(page);
    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');

    await page.getByTestId('rail-cam-laser').click();
    const panel = page.getByTestId('cam-laser-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 999) + (box?.width ?? 999)).toBeLessThanOrEqual(376);

    const btnBox = await page.getByTestId('cam-laser-generate-btn').boundingBox();
    expect(btnBox).not.toBeNull();
    expect(btnBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await page.getByTestId('cam-laser-tab-connect').click();
    const connectBox = await panel.boundingBox();
    expect((connectBox?.x ?? 999) + (connectBox?.width ?? 999)).toBeLessThanOrEqual(376);
    const detectBox = await page.getByTestId('cam-laser-detect-usb-btn').boundingBox();
    expect(detectBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    const dlBox = await page.getByTestId('cam-laser-download-tmp-btn').boundingBox();
    expect(dlBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'app-xtool-detect-usb-inner.png');
  });
});
