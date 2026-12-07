// Captures the base layers for the inner-screen frames from a running build of the app.
// The base is the built app at the inner-screen layout size (752 x 835 CSS px at 3x = 2256 x 2505,
// cropped to 2256 x 2504 by render_v2.py). The generator (inner_screen_v1.py) draws the designed
// changes on top. Base PNGs are git-ignored like every frame PNG.
// Usage (from the repo root, after `npm ci` in app/ and a build served by `npm run preview`):
//   INNER_APP_URL=<app url> node design/inner-screen/mockups/capture_base.mjs   (or pass the url as the first argument)
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(path.join(process.cwd(), 'app', 'package.json'));
const { chromium } = require('@playwright/test');
const here = path.dirname(fileURLToPath(import.meta.url));
const url = process.argv[2] ?? process.env.INNER_APP_URL;
if (!url) throw new Error('Pass the app url as an argument or set INNER_APP_URL.');
// Elements the frames redraw are hidden in the base so the overlay can place the new design.
const HIDE = {
  'inner-01-part-select': '[data-testid=selection-bar]{visibility:hidden!important}',
  'inner-02-long-press-menu': '[data-testid=canvas-context-menu]{visibility:hidden!important}',
  'inner-03-panel-numpad': '',
};
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 752, height: 835 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: 'block', bypassCSP: true });
const page = await ctx.newPage();
const settle = () => page.waitForTimeout(700);
const shot = async (name) => {
  await page.addStyleTag({ content: HIDE[name] + '[data-testid=desktop-tooltip]{display:none!important}' });
  await settle();
  await page.screenshot({ path: path.join(here, `${name}.base.png`) });
  console.log(name);
};
const btn = (name) => page.getByRole('button', { name, exact: false }).first();
await page.goto(url);
await page.getByTestId('app-canvas').waitFor();
await page.waitForTimeout(1500);
// inner-03: Sketch mode, Rectangle tool panel with the Width field focused, so the number pad shows.
await btn('Rectangle').tap();
await settle();
await page.locator('[data-testid^=popup-field-]').first().tap();
await shot('inner-03-panel-numpad');
// inner-02: Sketch mode with a drawn rectangle (taps clear of open ToolPopup at x=86..334, y=50..367), Select active.
await page.reload();
await page.getByTestId('app-canvas').waitFor();
await page.waitForTimeout(1200);
await btn('Rectangle').tap();
await settle();
await page.touchscreen.tap(150, 440);
await page.touchscreen.tap(330, 620);
await settle();
const ok = page.getByRole('button', { name: 'OK' }).first();
if (await ok.isVisible().catch(() => false)) await ok.tap();
await btn('Select').tap();
await page.touchscreen.tap(508, 488);
await shot('inner-02-long-press-menu');
// inner-01: Part mode, Select active.
await page.getByTestId('mode-dropdown').tap();
await page.getByTestId('mode-part').tap();
await page.waitForTimeout(2500);
await shot('inner-01-part-select');
await browser.close();
