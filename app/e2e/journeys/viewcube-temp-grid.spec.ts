import { expect, test, type Page } from '@playwright/test';
import { decodePng } from '../../tools/frameCheckDiff';
import { createHarnessClient, createInputDriver, gotoApp, type InputDriver } from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

async function pointOnCubeFaceUv(
  page: Page,
  faceId: string,
  u: number,
  v: number,
): Promise<{ x: number; y: number }> {
  return page.getByTestId(`view-cube-face-${faceId}`).evaluate(
    (faceEl, { targetU, targetV, id }) => {
      const svg = faceEl.closest('svg');
      if (!(svg instanceof SVGSVGElement)) throw new Error('Missing SVG parent');
      const raw = faceEl.getAttribute('data-quad') ?? '';
      const pts = raw.split(' ').map((pair) => {
        const [xs, ys] = pair.split(',');
        return { x: Number(xs), y: Number(ys) };
      });
      const [a, b, c, d] = pts;
      if (!a || !b || !c || !d) throw new Error(`Invalid data-quad on ${id}`);
      // faceUvAt uses a=(0,0), b=(1,0), d=(0,1), c=(1,1)
      const localX =
        a.x +
        (b.x - a.x) * targetU +
        (d.x - a.x) * targetV +
        (c.x - b.x - d.x + a.x) * targetU * targetV;
      const localY =
        a.y +
        (b.y - a.y) * targetU +
        (d.y - a.y) * targetV +
        (c.y - b.y - d.y + a.y) * targetU * targetV;
      const ctm = svg.getScreenCTM();
      if (!ctm) throw new Error('Missing SVG CTM');
      const pt = svg.createSVGPoint();
      pt.x = localX;
      pt.y = localY;
      const screen = pt.matrixTransform(ctm);
      return { x: screen.x, y: screen.y };
    },
    { id: faceId, targetU: u, targetV: v },
  );
}

async function tapPagePoint(
  page: Page,
  driver: InputDriver,
  pt: { x: number; y: number },
): Promise<void> {
  const canvas = await page.getByTestId('app-canvas').boundingBox();
  if (!canvas) throw new Error('Missing app-canvas');
  const cx = Math.floor(canvas.x + canvas.width / 2);
  const cy = Math.floor(canvas.y + canvas.height / 2);
  await driver.tap({ dx: Math.round(pt.x - cx), dy: Math.round(pt.y - cy) });
}

async function countNonBackgroundPixels(page: Page): Promise<number> {
  const png = await page.getByTestId('world-view-canvas').screenshot();
  const img = decodePng(new Uint8Array(png));
  const bgR = img.data[0] ?? 0;
  const bgG = img.data[1] ?? 0;
  const bgB = img.data[2] ?? 0;
  let nonBg = 0;
  const startX = Math.floor(img.width * 0.2);
  const endX = Math.floor(img.width * 0.8);
  const startY = Math.floor(img.height * 0.2);
  const endY = Math.floor(img.height * 0.8);
  for (let y = startY; y < endY; y += 2) {
    for (let x = startX; x < endX; x += 2) {
      const i = (y * img.width + x) * 4;
      const dr = Math.abs((img.data[i] ?? 0) - bgR);
      const dg = Math.abs((img.data[i + 1] ?? 0) - bgG);
      const db = Math.abs((img.data[i + 2] ?? 0) - bgB);
      if (dr + dg + db > 14) {
        nonBg += 1;
      }
    }
  }
  return nonBg;
}

test.describe('View Cube snap temporary reference grid', () => {
  test('shows temp grid for face, edge, and corner View Cube snaps and hides on orbit', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered on desktop and inner-screen.');
    test.setTimeout(180_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.deactivateTool('discard');

      // Switch to Part mode (starts at default iso-se without a View Cube snap).
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      const worldCanvas = page.getByTestId('world-view-canvas');
      await expect(worldCanvas).toBeVisible();
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'false');
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-view', 'none');
      await expect(worldCanvas).toHaveAttribute('data-grid-visible', 'true');

      if (testInfo.project.name === 'inner-screen-touch') {
        const card = await page.getByTestId('view-cube-card').boundingBox();
        if (!card) throw new Error('Missing view-cube-card bounding box');
        expect(card.x).toBeGreaterThan(376);
        const fitHit = await page.getByTestId('view-cube-fit').boundingBox();
        if (!fitHit) throw new Error('Missing view-cube-fit bounding box');
        expect(fitHit.width).toBeGreaterThanOrEqual(40);
      }

      // 1. Face snaps: Front, Right, Top (and opposite Back via Shift+click on desktop).
      await tapPagePoint(page, driver, await pointOnCubeFaceUv(page, 'front', 0.5, 0.5));
      await settledCamera(() => harness.readHarnessState());
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'true');
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-view', 'front');

      // Pan & zoom keep the temp grid visible.
      await driver.viewPan({ dx: 0, dy: 0 }, { dx: 40, dy: 25 });
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'true');
      if (testInfo.project.name === 'desktop-mouse') {
        await page.keyboard.press('=');
        await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'true');
        await page.keyboard.press('-');
        await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'true');
      }

      // Orbit hides temp grid immediately without changing persistent grid toggle.
      if (testInfo.project.name === 'desktop-mouse') {
        await driver.viewOrbit({ dx: 0, dy: 0 }, { dx: -55, dy: 35 }, 8);
      } else {
        // Touch face tap locks the face against 1-finger canvas orbit; dragging the View Cube orbits freely.
        const cubeBox = await page.getByTestId('view-cube').boundingBox();
        const canvas = await page.getByTestId('app-canvas').boundingBox();
        if (!cubeBox || !canvas) throw new Error('Missing cube or canvas');
        const cx = Math.floor(canvas.x + canvas.width / 2);
        const cy = Math.floor(canvas.y + canvas.height / 2);
        const start = {
          dx: Math.round(cubeBox.x + cubeBox.width / 2 - cx),
          dy: Math.round(cubeBox.y + cubeBox.height / 2 - cy),
        };
        await driver.drag(start, { dx: start.dx + 18, dy: start.dy + 18 }, 6);
      }
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'false');
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-view', 'none');
      await expect(worldCanvas).toHaveAttribute('data-grid-visible', 'true');

      // Snap Top -> Edge (top-front) -> Front -> Corner (iso-se) -> Right -> Corner (iso-bottom-se).
      await tapPagePoint(page, driver, await pointOnCubeFaceUv(page, 'top', 0.5, 0.5));
      await settledCamera(() => harness.readHarnessState());
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'true');
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-view', 'top');

      // Bottom edge of Top face -> edge-top-front (exposes both TOP and FRONT faces).
      await tapPagePoint(page, driver, await pointOnCubeFaceUv(page, 'top', 0.5, 0.08));
      await settledCamera(() => harness.readHarnessState());
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'true');
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-view', 'edge-top-front');

      await tapPagePoint(page, driver, await pointOnCubeFaceUv(page, 'front', 0.5, 0.5));
      await settledCamera(() => harness.readHarnessState());
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'true');
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-view', 'front');

      // Top-right corner of Front face -> iso-se (exposes FRONT, RIGHT, TOP).
      await tapPagePoint(page, driver, await pointOnCubeFaceUv(page, 'front', 0.92, 0.92));
      await settledCamera(() => harness.readHarnessState());
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'true');
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-view', 'iso-se');

      await tapPagePoint(page, driver, await pointOnCubeFaceUv(page, 'right', 0.5, 0.5));
      await settledCamera(() => harness.readHarnessState());
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'true');
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-view', 'right');

      // Bottom-left corner of Right face -> iso-bottom-se.
      await tapPagePoint(page, driver, await pointOnCubeFaceUv(page, 'right', 0.08, 0.08));
      await settledCamera(() => harness.readHarnessState());
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'true');
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-view', 'iso-bottom-se');

      // Orbiting away from an edge/corner snap (unlocked) hides the temp grid via canvas orbit on both desktop and touch.
      await driver.viewOrbit({ dx: 0, dy: 0 }, { dx: -25, dy: 55 }, 8);
      await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'false');

      if (testInfo.project.name === 'desktop-mouse') {
        // Opposite face snap via Shift+click (Front -> Back) works too.
        await page.getByTestId('view-cube-face-front').click({ modifiers: ['Shift'] });
        await settledCamera(() => harness.readHarnessState());
        await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'true');
        await expect(worldCanvas).toHaveAttribute('data-temp-grid-view', 'back');

        // Persistent grid OFF still shows temp grid when snapped, and hides on orbit.
        await page.keyboard.press('Shift+G');
        await expect(worldCanvas).toHaveAttribute('data-grid-visible', 'false');
        await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'true');
        expect(await countNonBackgroundPixels(page)).toBeGreaterThan(200);

        await driver.viewOrbit({ dx: 0, dy: 0 }, { dx: 45, dy: -25 }, 8);
        await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'false');
        await expect(worldCanvas).toHaveAttribute('data-grid-visible', 'false');

        // Restore persistent grid ON.
        await page.keyboard.press('Shift+G');
        await expect(worldCanvas).toHaveAttribute('data-grid-visible', 'true');
      } else {
        // Touch drag on View Cube also hides temp grid.
        await tapPagePoint(page, driver, await pointOnCubeFaceUv(page, 'front', 0.5, 0.5));
        await settledCamera(() => harness.readHarnessState());
        await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'true');
        const cubeBox = await page.getByTestId('view-cube').boundingBox();
        const canvas = await page.getByTestId('app-canvas').boundingBox();
        if (!cubeBox || !canvas) throw new Error('Missing cube or canvas');
        const cx = Math.floor(canvas.x + canvas.width / 2);
        const cy = Math.floor(canvas.y + canvas.height / 2);
        const start = {
          dx: Math.round(cubeBox.x + cubeBox.width / 2 - cx),
          dy: Math.round(cubeBox.y + cubeBox.height / 2 - cy),
        };
        await driver.drag(start, { dx: start.dx - 18, dy: start.dy - 18 }, 6);
        await expect(worldCanvas).toHaveAttribute('data-temp-grid-visible', 'false');
      }
    } finally {
      await driver.dispose();
    }
  });
});
