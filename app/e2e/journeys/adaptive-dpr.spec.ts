import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';
import { makeSphereMesh, toBinaryStl } from '../perf/meshFixture';

type AdaptiveRenderStats = {
  readonly drawCount: number;
  readonly rafDraws: number;
  readonly maxDrawsPerFrame: number;
  readonly skippedHiddenDraws: number;
  readonly pixelRatio: number;
  readonly restingPixelRatio: number;
  readonly isInteracting: boolean;
  readonly width: number;
};

function attachErrorCollector(page: Page): () => void {
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  return () => {
    expect(errors).toEqual([]);
  };
}

async function readRenderStats(canvas: Locator): Promise<AdaptiveRenderStats> {
  const stats = await canvas.evaluate((el) => {
    const c = el as HTMLCanvasElement & {
      renderStats?: Omit<AdaptiveRenderStats, 'width'>;
    };
    const s = c.renderStats;
    if (!s) return null;
    return {
      drawCount: s.drawCount,
      rafDraws: s.rafDraws,
      maxDrawsPerFrame: s.maxDrawsPerFrame,
      skippedHiddenDraws: s.skippedHiddenDraws,
      pixelRatio: s.pixelRatio,
      restingPixelRatio: s.restingPixelRatio,
      isInteracting: s.isInteracting,
      width: c.width,
    };
  });
  if (!stats) throw new Error('Expected canvas renderStats');
  return stats;
}

async function loadPartSphere(page: Page, name: string): Promise<Locator> {
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  const mesh = makeSphereMesh(2_000);
  await page.getByTestId('file-open-input').setInputFiles({
    name,
    mimeType: 'model/stl',
    buffer: Buffer.from(toBinaryStl(mesh)),
  });
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  const canvas = page.getByTestId('world-view-canvas');
  await expect(canvas).not.toHaveAttribute('data-solid-count', '0', { timeout: 60_000 });
  return canvas;
}

test.describe('P1-B adaptive quality (adaptiveDpr)', () => {
  test.use({ actionTimeout: 15_000 });

  test('lowers pixel ratio to 1.25 while interacting and restores crisp full DPR at rest', async ({
    page,
    browser,
  }, testInfo) => {
    const hiDpiDesktop =
      testInfo.project.name === 'desktop-mouse'
        ? await browser.newContext({
            viewport: { width: 1280, height: 720 },
            deviceScaleFactor: 2,
          })
        : null;
    const targetPage = hiDpiDesktop ? await hiDpiDesktop.newPage() : page;
    try {
      const assertClean = attachErrorCollector(targetPage);
      await gotoApp(targetPage, '/?3da-test=1&flag-adaptiveDpr=1');
      const canvas = await loadPartSphere(targetPage, 'adaptive-dpr-drag.stl');
      await targetPage.waitForTimeout(200);

      const box = await canvas.boundingBox();
      if (!box) throw new Error('world-view-canvas boundingBox missing');
      const cx = Math.round(box.x + box.width / 2);
      const cy = Math.round(box.y + box.height / 2);

      const restingBefore = await readRenderStats(canvas);
      expect(restingBefore.restingPixelRatio).toBe(2);
      expect(restingBefore.pixelRatio).toBe(2);
      expect(restingBefore.isInteracting).toBe(false);
      expect(restingBefore.width).toBe(Math.round(box.width * 2));

      const cdp =
        testInfo.project.name === 'desktop-mouse'
          ? null
          : await targetPage.context().newCDPSession(targetPage);

      if (cdp === null) {
        await targetPage.mouse.move(cx, cy);
        await targetPage.mouse.down({ button: 'middle' });
        await targetPage.mouse.move(cx + 28, cy + 16);
      } else {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: cx - 35, y: cy, id: 1 }],
        });
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [
            { x: cx - 35, y: cy, id: 1 },
            { x: cx + 35, y: cy, id: 2 },
          ],
        });
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [
            { x: cx - 10, y: cy + 20, id: 1 },
            { x: cx + 60, y: cy + 20, id: 2 },
          ],
        });
      }

      await expect.poll(async () => (await readRenderStats(canvas)).pixelRatio).toBe(1.25);
      const midDrag = await readRenderStats(canvas);
      expect(midDrag.isInteracting).toBe(true);
      expect(midDrag.width).toBe(Math.round(box.width * 1.25));

      if (cdp === null) {
        await targetPage.mouse.up({ button: 'middle' });
      } else {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          touchPoints: [{ x: cx + 60, y: cy + 20, id: 2 }],
        });
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          touchPoints: [],
        });
      }

      await expect.poll(async () => (await readRenderStats(canvas)).pixelRatio).toBe(2);
      const settled = await readRenderStats(canvas);
      expect(settled.isInteracting).toBe(false);
      expect(settled.width).toBe(Math.round(box.width * 2));

      assertClean();
    } finally {
      await hiDpiDesktop?.close();
    }
  });

  test('renders a pixel-identical settled frame to adaptiveDpr=0 after orbiting', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop HiDPI still-frame parity.');
    const ctxOn = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 2,
    });
    const ctxOff = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 2,
    });
    try {
      const pageOn = await ctxOn.newPage();
      const pageOff = await ctxOff.newPage();
      const assertCleanOn = attachErrorCollector(pageOn);
      const assertCleanOff = attachErrorCollector(pageOff);

      const captureAfterOrbit = async (p: Page, url: string): Promise<string> => {
        await gotoApp(p, url);
        const canvas = await loadPartSphere(p, 'still-parity.stl');
        await p.waitForTimeout(200);
        const box = await canvas.boundingBox();
        if (!box) throw new Error('world-view-canvas boundingBox missing');
        const cx = Math.round(box.x + box.width / 2);
        const cy = Math.round(box.y + box.height / 2);
        await p.mouse.move(cx, cy);
        await p.mouse.down({ button: 'middle' });
        for (let i = 1; i <= 5; i += 1) {
          await p.mouse.move(cx + i * 10, cy + i * 5);
        }
        await p.mouse.up({ button: 'middle' });
        await expect.poll(async () => (await readRenderStats(canvas)).pixelRatio).toBe(2);
        await p.waitForTimeout(50);
        return canvas.evaluate((el) => {
          el.dispatchEvent(new CustomEvent('3da:prepare-capture'));
          return (el as HTMLCanvasElement).toDataURL('image/png');
        });
      };

      const pngOn = await captureAfterOrbit(pageOn, '/?3da-test=1&flag-adaptiveDpr=1');
      const pngOff = await captureAfterOrbit(pageOff, '/?3da-test=1&flag-adaptiveDpr=0');
      expect(pngOn).toBe(pngOff);

      assertCleanOn();
      assertCleanOff();
    } finally {
      await ctxOn.close();
      await ctxOff.close();
    }
  });

  test('skips WebGL draws while document.hidden and draws when visibility returns', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop hidden-tab skip check.');
    const assertClean = attachErrorCollector(page);
    await gotoApp(page, '/?3da-test=1&flag-adaptiveDpr=1');
    const canvas = await loadPartSphere(page, 'hidden-skip.stl');
    await page.waitForTimeout(200);

    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await canvas.evaluate((el) => {
      (el as HTMLCanvasElement & { renderStats?: { reset: () => void } }).renderStats?.reset();
    });

    const box = await canvas.boundingBox();
    if (!box) throw new Error('world-view-canvas boundingBox missing');
    const cx = Math.round(box.x + box.width / 2);
    const cy = Math.round(box.y + box.height / 2);
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(cx + 30, cy + 15);
    await page.mouse.up({ button: 'middle' });
    await page.waitForTimeout(100);

    const hiddenStats = await readRenderStats(canvas);
    expect(hiddenStats.drawCount).toBe(0);
    expect(hiddenStats.skippedHiddenDraws).toBeGreaterThan(0);

    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect
      .poll(async () => (await readRenderStats(canvas)).drawCount)
      .toBeGreaterThanOrEqual(1);

    assertClean();
  });

  test('allows explicit opt-out via ?flag-adaptiveDpr=0 with fixed DPR', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop opt-out parity check.');
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 2,
    });
    try {
      const page = await ctx.newPage();
      const assertClean = attachErrorCollector(page);
      await gotoApp(page, '/?3da-test=1&flag-adaptiveDpr=0');
      const canvas = await loadPartSphere(page, 'adaptive-optout.stl');
      await page.waitForTimeout(200);

      const box = await canvas.boundingBox();
      if (!box) throw new Error('world-view-canvas boundingBox missing');
      const cx = Math.round(box.x + box.width / 2);
      const cy = Math.round(box.y + box.height / 2);

      await page.mouse.move(cx, cy);
      await page.mouse.down({ button: 'middle' });
      await page.mouse.move(cx + 28, cy + 16);
      await page.waitForTimeout(60);

      const midDrag = await readRenderStats(canvas);
      expect(midDrag.pixelRatio).toBe(2);
      expect(midDrag.isInteracting).toBe(false);

      await page.mouse.up({ button: 'middle' });
      assertClean();
    } finally {
      await ctx.close();
    }
  });
});
