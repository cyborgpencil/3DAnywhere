// Drag direction of the view: the model follows the pointer (desktop CAD turntable convention).
// Cube drag and canvas orbit (middle-drag) must turn the cube the same way.
import { expect, test, type Page } from '@playwright/test';
import type { CameraState } from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver, type InputDriver } from '../../drivers';

type Pt = { x: number; y: number };

/** Screen centres of the cube faces currently drawn (the faces turned toward the viewer). */
async function cubeFaceCentres(page: Page): Promise<Record<string, Pt>> {
  const out: Record<string, Pt> = {};
  for (const face of await page.locator('[data-testid^="view-cube-face-"]').all()) {
    const id = ((await face.getAttribute('data-testid')) ?? '').replace('view-cube-face-', '');
    const r = await face.boundingBox();
    if (r) out[id] = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }
  return out;
}

/** Mean screen movement of the faces drawn both before and after: how the cube turned. */
function meanMove(before: Record<string, Pt>, after: Record<string, Pt>): Pt {
  const ids = Object.keys(before).filter((id) => id in after);
  expect(ids.length).toBeGreaterThan(0);
  const sum = ids.reduce(
    (s, id) => ({
      x: s.x + (after[id]?.x ?? 0) - (before[id]?.x ?? 0),
      y: s.y + (after[id]?.y ?? 0) - (before[id]?.y ?? 0),
    }),
    { x: 0, y: 0 },
  );
  return { x: sum.x / ids.length, y: sum.y / ids.length };
}

/** Camera azimuth about world Z (degrees) and elevation above the XY plane. */
function azimuthElevation(cam: CameraState): { az: number; el: number } {
  const x = cam.position.x - cam.target.x;
  const y = cam.position.y - cam.target.y;
  const z = cam.position.z - cam.target.z;
  return {
    az: (Math.atan2(y, x) * 180) / Math.PI,
    el: (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI,
  };
}

async function cubeOffset(page: Page): Promise<{ dx: number; dy: number }> {
  const canvas = await page.getByTestId('app-canvas').boundingBox();
  const cube = await page.getByTestId('view-cube').boundingBox();
  if (!canvas || !cube) throw new Error('missing canvas or cube');
  return {
    dx: Math.round(cube.x + cube.width / 2 - Math.floor(canvas.x + canvas.width / 2)),
    dy: Math.round(cube.y + cube.height / 2 - Math.floor(canvas.y + canvas.height / 2)),
  };
}

async function shot(page: Page, name: string): Promise<void> {
  const dir = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env?.['PROOF_DIR'];
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
}

type Ctx = { page: Page; driver: InputDriver; read: () => Promise<CameraState> };

async function setup(page: Page, testInfo: Parameters<typeof createInputDriver>[1]): Promise<Ctx> {
  await gotoApp(page);
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);
  await expect
    .poll(async () => (await harness.readHarnessState()).launch.status)
    .not.toMatch(/^(idle|loading)$/);
  if ((await page.getByTestId('recovery-prompt-discard').count()) > 0) {
    await page.getByTestId('recovery-prompt-discard').click();
  }
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.deactivateTool('discard');
  // Tip the cube to an iso-like view first (up-left shows Top, Front and Right).
  const from = await cubeOffset(page);
  await driver.drag(from, { dx: from.dx - 20, dy: from.dy - 20 }, 8);
  return { page, driver, read: async () => (await harness.readHarnessState()).camera };
}

const DRAGS = [
  { name: 'left', dx: -1, dy: 0 },
  { name: 'right', dx: 1, dy: 0 },
  { name: 'down', dx: 0, dy: 1 },
  { name: 'up', dx: 0, dy: -1 },
] as const;

test.describe('view drag direction: the cube follows the pointer', () => {
  for (const d of DRAGS) {
    test(`cube drag ${d.name} turns the cube ${d.name}`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse matrix.');
      const c = await setup(page, testInfo);
      const before = await cubeFaceCentres(page);
      await shot(page, `cube-drag-${d.name}-0-before`);
      const from = await cubeOffset(page);
      await c.driver.drag(from, { dx: from.dx + d.dx * 20, dy: from.dy + d.dy * 20 }, 8);
      const move = meanMove(before, await cubeFaceCentres(page));
      await shot(page, `cube-drag-${d.name}-1-after`);
      if (d.dx !== 0) expect(Math.sign(move.x)).toBe(d.dx);
      if (d.dy !== 0) expect(Math.sign(move.y)).toBe(d.dy);
    });

    test(`canvas orbit drag ${d.name} turns the cube ${d.name}`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse matrix.');
      const c = await setup(page, testInfo);
      const before = await cubeFaceCentres(page);
      await shot(page, `canvas-orbit-${d.name}-0-before`);
      await c.driver.viewOrbit({ dx: -200, dy: 0 }, { dx: d.dx * 100, dy: d.dy * 100 }, 8);
      const move = meanMove(before, await cubeFaceCentres(page));
      await shot(page, `canvas-orbit-${d.name}-1-after`);
      if (d.dx !== 0) expect(Math.sign(move.x)).toBe(d.dx);
      if (d.dy !== 0) expect(Math.sign(move.y)).toBe(d.dy);
    });

    test(`cube drag and canvas orbit ${d.name} turn the camera the same way`, async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse matrix.');
      const c = await setup(page, testInfo);
      const start = azimuthElevation(await c.read());
      const from = await cubeOffset(page);
      await c.driver.drag(from, { dx: from.dx + d.dx * 20, dy: from.dy + d.dy * 20 }, 8);
      const viaCube = azimuthElevation(await c.read());
      // Back to the start view, then the same drag on the canvas.
      await c.driver.drag(from, { dx: from.dx - d.dx * 20, dy: from.dy - d.dy * 20 }, 8);
      await c.driver.viewOrbit({ dx: -200, dy: 0 }, { dx: d.dx * 100, dy: d.dy * 100 }, 8);
      const viaCanvas = azimuthElevation(await c.read());
      const turn = (v: { az: number; el: number }): { az: number; el: number } => ({
        az: Math.sign(Math.round((v.az - start.az) * 10)) + 0,
        el: Math.sign(Math.round((v.el - start.el) * 10)) + 0,
      });
      expect(turn(viaCanvas)).toEqual(turn(viaCube));
    });
  }
});
