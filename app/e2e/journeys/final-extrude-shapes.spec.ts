// Final acceptance: five extruded shapes built through the UI with the real OCCT kernel.
// Each test asserts a solid exists, checks its volume and bounding box, and saves a screenshot
// (inner-screen projects: 752 x 835 CSS px at 3x = 2256 x 2504 px).
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  setExtrudeThickness,
  type HarnessClient,
  type InputDriver,
  type InputKind,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const DEPTH_MM = 10;

type Box = { readonly x: number; readonly y: number; readonly z: number };

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function openExtrudeAndApply(
  page: Page,
  opts: { readonly thicknessMm?: number; readonly inputKind?: InputKind } = {},
): Promise<void> {
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await expect(page.getByTestId('rail-part-extrude')).toBeEnabled();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await waitForKernel(page);
  await expect(page.getByTestId('extrude-distance')).toContainText(`${String(DEPTH_MM)}.00`);
  if (opts.thicknessMm !== undefined) {
    await setExtrudeThickness(page, opts.thicknessMm, opts.inputKind ?? 'touch');
    await expect(page.getByTestId('extrude-result')).toHaveAttribute(
      'data-result',
      opts.thicknessMm > 0 ? 'solid' : 'surface',
    );
  }
  await expect(page.getByTestId('extrude-apply')).toBeEnabled();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('status-pill')).toContainText('Extrude applied');
  // Owner decision 2026-12-04: the panel stays open after apply and Select is the tool.
  await expect(page.getByTestId('extrude-panel')).toHaveAttribute('data-applied', 'true');
  await page.getByTestId('extrude-cancel').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

type ModelSummary = NonNullable<Awaited<ReturnType<HarnessClient['readHarnessState']>>['model']>;
type ShapeSummary = ModelSummary['shapes'][number];

async function readSolid(harness: HarnessClient, expectedVolumeMm3: number): Promise<ShapeSummary> {
  const latest = async (): Promise<ShapeSummary | null> => {
    const model = (await harness.readHarnessState()).model ?? null;
    if (model?.status !== 'ok') return null;
    return model.shapes[model.shapes.length - 1] ?? null;
  };
  await expect
    .poll(
      async () => {
        const vol = (await latest())?.volumeMm3 ?? -1;
        return Math.abs(vol - expectedVolumeMm3) <= expectedVolumeMm3 * 0.001;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  const shape = await latest();
  if (!shape) throw new Error('No solid after Extrude');
  return shape;
}

function expectSize(
  bbox: { readonly min: Box; readonly max: Box },
  size: { readonly x: number; readonly y: number; readonly z: number },
): void {
  expect(bbox.max.x - bbox.min.x).toBeCloseTo(size.x, 0);
  expect(bbox.max.y - bbox.min.y).toBeCloseTo(size.y, 0);
  expect(bbox.max.z - bbox.min.z).toBeCloseTo(size.z, 0);
}

async function saveShot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  // Wait until the tessellated body is in the 3D scene, then let a frame render.
  await expect(page.getByTestId('world-view-canvas')).not.toHaveAttribute('data-solid-count', '0', {
    timeout: 60_000,
  });
  await page.waitForTimeout(500);
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await testInfo.attach(name, { path, contentType: 'image/png' });
}

async function setup(
  page: Page,
  testInfo: TestInfo,
): Promise<{
  driver: InputDriver;
  harness: HarnessClient;
}> {
  test.setTimeout(600_000);
  await page.goto('/');
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);
  await harness.waitForSolverReady();
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  return { driver, harness };
}

// 4 CSS px per mm at the default sketch zoom.
test.describe('final tests: five extruded shapes', () => {
  test('1 · rectangle → box', async ({ page }, testInfo) => {
    const { driver, harness } = await setup(page, testInfo);
    try {
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 120, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();
      await openExtrudeAndApply(page);
      const solid = await readSolid(harness, 30 * 20 * DEPTH_MM);
      expectSize(solid.boundingBoxMm, { x: 30, y: 20, z: DEPTH_MM });
      expect(solid.faceCount).toBe(6);
      await saveShot(page, testInfo, 'shape-1-box');
    } finally {
      await driver.dispose();
    }
  });

  test('2 · circle → cylinder', async ({ page }, testInfo) => {
    const { driver, harness } = await setup(page, testInfo);
    try {
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 0, dy: 0 });
      await page.getByTestId('popup-field-diameter').click();
      await enterNumericValue(page, driver.kind, '30', 'done');
      await page.getByTestId('tool-popup-apply').click();
      await openExtrudeAndApply(page);
      const solid = await readSolid(harness, Math.PI * 15 * 15 * DEPTH_MM);
      expectSize(solid.boundingBoxMm, { x: 30, y: 30, z: DEPTH_MM });
      expect(solid.faceCount).toBe(3);
      await saveShot(page, testInfo, 'shape-2-cylinder');
    } finally {
      await driver.dispose();
    }
  });

  test('3 · closed polyline → triangular prism', async ({ page }, testInfo) => {
    const { driver, harness } = await setup(page, testInfo);
    try {
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 160, dy: 0 });
      await driver.tap({ dx: 0, dy: -120 });
      await driver.tap({ dx: 0, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');
      await openExtrudeAndApply(page);
      const solid = await readSolid(harness, 0.5 * 40 * 30 * DEPTH_MM);
      expectSize(solid.boundingBoxMm, { x: 40, y: 30, z: DEPTH_MM });
      expect(solid.faceCount).toBe(5);
      await saveShot(page, testInfo, 'shape-3-triangle-prism');
    } finally {
      await driver.dispose();
    }
  });

  test('4 · line + arc (D profile) → half-round block', async ({ page }, testInfo) => {
    const { driver, harness } = await setup(page, testInfo);
    try {
      // 40 mm chord, then a 3-point arc back to its start through the top: a semicircle, r = 20.
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 160, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-tool-sketch.arc').click();
      await driver.tap({ dx: 160, dy: 0 });
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 80, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();
      await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');
      await openExtrudeAndApply(page);
      const solid = await readSolid(harness, 0.5 * Math.PI * 20 * 20 * DEPTH_MM);
      expectSize(solid.boundingBoxMm, { x: 40, y: 20, z: DEPTH_MM });
      expect(solid.faceCount).toBe(4);
      await saveShot(page, testInfo, 'shape-4-arc-profile');
    } finally {
      await driver.dispose();
    }
  });

  test('5 · open L sketch → surface at 0 mm, solid with 2 mm thickness', async ({
    page,
  }, testInfo) => {
    const { driver, harness } = await setup(page, testInfo);
    try {
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 160, dy: 0 });
      await driver.tap({ dx: 160, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();
      await expect(page.getByTestId('open-end-tag')).toHaveCount(2);

      // 0 mm thickness (the default) makes a surface: no volume.
      await openExtrudeAndApply(page, { thicknessMm: 0, inputKind: driver.kind });
      await expect
        .poll(
          async () => {
            const m = (await harness.readHarnessState()).model;
            return m?.status === 'ok' ? 'ok' : `${m?.status ?? 'none'}: ${m?.error ?? ''}`;
          },
          { timeout: 60_000 },
        )
        .toBe('ok');
      const surface = (await harness.readHarnessState()).model?.shapes[0];
      expect(surface?.volumeMm3 ?? -1).toBeCloseTo(0, 3);
      await saveShot(page, testInfo, 'shape-5a-open-surface');

      // Edit it to a 2 mm wall: a solid L, area = 2 × (40 + 20) = 120 mm².
      const doc = await harness.readDocument();
      const comp = doc.nodes[doc.activeComponentId];
      const featureId = comp?.kind === 'component' ? (comp.features[0]?.id ?? '') : '';
      await page.getByTestId('rail-features').click();
      await page.getByTestId(`timeline-edit-${featureId}`).click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await setExtrudeThickness(page, 2, driver.kind);
      await expect(page.getByTestId('extrude-result')).toHaveAttribute('data-result', 'solid');
      await page.getByTestId('extrude-apply').click();
      // Owner decision 2026-12-04: the panel stays open after apply and Select is the tool.
      await expect(page.getByTestId('extrude-panel')).toHaveAttribute('data-applied', 'true');
      await page.getByTestId('extrude-cancel').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      const solid = await readSolid(harness, 2 * (40 + 20) * DEPTH_MM);
      // Centred wall, square ends: the corner adds half the wall (1 mm) on the outside.
      expectSize(solid.boundingBoxMm, { x: 41, y: 21, z: DEPTH_MM });
      await saveShot(page, testInfo, 'shape-5-open-thickened');
    } finally {
      await driver.dispose();
    }
  });
});
