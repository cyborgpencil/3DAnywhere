import { expect, type Page } from '@playwright/test';
import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { settledCamera } from '../../drivers/cameraFrames.ts';
import type { FrameScenarioContext } from '../registry.ts';
import type { HarnessClient, InputDriver } from '../../drivers/index.ts';
import { pickSelectMode } from '../../drivers/selectOptions';

const KERNEL_WAIT_MS = 480_000;

function projectWorldPx(
  pt: { readonly x: number; readonly y: number; readonly z: number },
  camera: Awaited<ReturnType<HarnessClient['readHarnessState']>>['camera'],
  viewport: { readonly width: number; readonly height: number },
): { readonly x: number; readonly y: number } {
  const zoom = Math.max(camera.zoom, 0.1);
  const aspect = viewport.width / Math.max(viewport.height, 1);
  const dist = Math.hypot(
    camera.position.x - camera.target.x,
    camera.position.y - camera.target.y,
    camera.position.z - camera.target.z,
  );
  const far = Math.max(50_000, Math.max(dist, 1) * 100);
  const cam =
    camera.projection === 'orthographic'
      ? new OrthographicCamera(
          -viewport.width / 2 / (zoom * 4),
          viewport.width / 2 / (zoom * 4),
          viewport.height / 2 / (zoom * 4),
          -viewport.height / 2 / (zoom * 4),
          -far,
          far,
        )
      : new PerspectiveCamera(
          50,
          aspect,
          Math.max(0.01, Math.min(1, Math.max(dist, 1) * 0.002)),
          far,
        );
  if (cam instanceof PerspectiveCamera) cam.zoom = zoom;
  cam.position.set(camera.position.x, camera.position.y, camera.position.z);
  cam.up.set(camera.up.x, camera.up.y, camera.up.z);
  cam.lookAt(camera.target.x, camera.target.y, camera.target.z);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  const v = new Vector3(pt.x, pt.y, pt.z).project(cam);
  return { x: ((v.x + 1) / 2) * viewport.width, y: ((-v.y + 1) / 2) * viewport.height };
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function tapWorldPoint(
  page: Page,
  harness: HarnessClient,
  driver: InputDriver,
  world: { readonly x: number; readonly y: number; readonly z: number },
): Promise<void> {
  const camera = await settledCamera(() => harness.readHarnessState());
  const box = await page.getByTestId('world-view-canvas').boundingBox();
  if (!box) throw new Error('world-view-canvas missing boundingBox');
  const scr = projectWorldPx(world, camera, { width: box.width, height: box.height });
  await driver.tap({ dx: scr.x - box.width / 2, dy: scr.y - box.height / 2 });
}

/** Seeds two separated extruded bodies, each with a face-center sketch point on its top face. */
export async function setupBridgeScene(
  page: Page,
  harness: HarnessClient,
  driver: InputDriver,
): Promise<readonly [{ x: number; y: number; z: number }, { x: number; y: number; z: number }]> {
  await harness.waitForSolverReady();
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();

  // Body 1 left rectangle -> Part mode -> Extrude 1.
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -160, dy: 40 });
  await driver.tap({ dx: -60, dy: -40 });
  await page.getByTestId('tool-popup-apply').click();

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await waitForKernel(page);
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-apply')).toBeEnabled();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

  // Body 2 right rectangle -> Part mode -> Extrude 2 (New body).
  await page.getByTestId('bottom-tab-add').click();
  await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
  await page.getByTestId('new-sketch-plane-xy').click();
  await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: 60, dy: 40 });
  await driver.tap({ dx: 160, dy: -40 });
  await page.getByTestId('tool-popup-apply').click();

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await page.getByTestId('extrude-op-new').click();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
    timeout: 60_000,
  });

  await page.getByTestId('view-cube-fit').click();
  const state = await harness.readHarnessState();
  const shapes = state.model?.shapes ?? [];
  const sorted = [...shapes].sort((a, b) => a.boundingBoxMm.min.x - b.boundingBoxMm.min.x);
  const s0 = sorted[0];
  const s1 = sorted[1];
  if (!s0 || !s1) throw new Error('Expected two extruded shapes in Bridge scene');
  const b1 = s0.boundingBoxMm;
  const b2 = s1.boundingBoxMm;
  const pt1 = { x: (b1.min.x + b1.max.x) / 2, y: (b1.min.y + b1.max.y) / 2, z: b1.max.z };
  const pt2 = { x: (b2.min.x + b2.max.x) / 2, y: (b2.min.y + b2.max.y) / 2, z: b2.max.z };

  // Face-center node on Body 1 top face.
  await pickSelectMode(page, 'face');
  await tapWorldPoint(page, harness, driver, pt1);
  await page.getByTestId('bottom-tab-add').click();
  await page.getByTestId('new-sketch-use-face').click();
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
  await settledCamera(() => harness.readHarnessState());
  await page.getByTestId('rail-tool-sketch.node').click();
  await driver.tap({ dx: 0, dy: 0 });
  await page.getByTestId('tool-popup-apply').click();

  // Switch back to Part mode and place face-center node on Body 2 top face.
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('view-cube-fit').click();
  await pickSelectMode(page, 'face');
  await tapWorldPoint(page, harness, driver, pt2);
  await page.getByTestId('bottom-tab-add').click();
  await page.getByTestId('new-sketch-use-face').click();
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
  await settledCamera(() => harness.readHarnessState());
  await page.getByTestId('rail-tool-sketch.node').click();
  await driver.tap({ dx: 0, dy: 0 });
  await page.getByTestId('tool-popup-apply').click();

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('view-cube-fit').click();
  await settledCamera(() => harness.readHarnessState());
  return [pt1, pt2];
}

/** Reproduces `bridge-02-pick-nodes`: Bridge active with Node 1 picked and pointer hovering Node 2. */
export async function runBridge02PickNodesScenario(ctx: FrameScenarioContext): Promise<void> {
  const [, pt2] = await setupBridgeScene(ctx.page, ctx.harness, ctx.driver);
  await ctx.page.getByTestId('rail-part-bridge').click();
  await expect(ctx.page.getByTestId('bridge-panel')).toBeVisible();
  await ctx.page
    .getByTestId('bridge-node-chip-1')
    .getByRole('button', { name: 'Clear node 2' })
    .click();
  const camera = await settledCamera(() => ctx.harness.readHarnessState());
  const box = await ctx.page.getByTestId('world-view-canvas').boundingBox();
  if (box) {
    const scr2 = projectWorldPx(pt2, camera, { width: box.width, height: box.height });
    await ctx.page.mouse.move(box.x + scr2.x, box.y + scr2.y);
  }
  await expect(ctx.page.getByTestId('bridge-canvas-overlay')).toBeVisible();
  await expect(ctx.page.getByTestId('bridge-length-chip')).toBeVisible();
}

/** Reproduces `bridge-03-preview-panel`: Bridge open with two nodes auto-filled and turquoise live preview. */
export async function runBridge03PreviewPanelScenario(ctx: FrameScenarioContext): Promise<void> {
  await setupBridgeScene(ctx.page, ctx.harness, ctx.driver);
  await ctx.page.getByTestId('rail-part-bridge').click();
  await expect(ctx.page.getByTestId('bridge-panel')).toBeVisible();
  await expect(ctx.page.getByTestId('bridge-ok')).toBeDisabled();
  await expect(ctx.page.getByTestId('world-view-canvas')).toHaveAttribute(
    'data-tool-preview',
    'add',
    {
      timeout: 60_000,
    },
  );
}
