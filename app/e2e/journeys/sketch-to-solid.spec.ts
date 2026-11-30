// Sketch to extruded solid: regressions found in the 2026-11-30 gap audit.
// Real OCCT worker, real tools, all three input projects. 4 CSS px per mm at the default zoom.
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  type HarnessClient,
  type InputDriver,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

type Doc = Awaited<ReturnType<HarnessClient['readDocument']>>;

async function setup(
  page: Page,
  testInfo: TestInfo,
): Promise<{ driver: InputDriver; harness: HarnessClient }> {
  test.setTimeout(600_000);
  await page.goto('/');
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);
  await harness.waitForSolverReady();
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  return { driver, harness };
}

async function extrudeApply(page: Page): Promise<void> {
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
  await expect(page.getByTestId('extrude-apply')).toBeEnabled();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

/** Polls until the committed model has exactly these volumes (±0.5%), in order. */
async function expectVolumes(harness: HarnessClient, volumes: readonly number[]): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status !== 'ok' || model.shapes.length !== volumes.length) return false;
        return model.shapes.every((shape, i) => {
          const want = volumes[i] ?? 0;
          return Math.abs(shape.volumeMm3 - want) <= Math.max(1, want * 0.005);
        });
      },
      { timeout: 60_000 },
    )
    .toBe(true);
}

async function expectSolidCount(page: Page, count: number): Promise<void> {
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
    'data-solid-count',
    String(count),
    { timeout: 60_000 },
  );
}

function featureCount(doc: Doc): number {
  const comp = doc.nodes[doc.activeComponentId];
  return comp?.kind === 'component' ? comp.features.length : -1;
}

function sketchLines(doc: Doc): { a: [number, number]; b: [number, number] }[] {
  const sketch = doc.nodes[doc.activeSketchId ?? ''];
  if (sketch?.kind !== 'sketch') return [];
  const pt = (id: string): [number, number] => {
    const e = sketch.entities[id];
    return e?.kind === 'point' ? [e.xMm, e.yMm] : [NaN, NaN];
  };
  return Object.values(sketch.entities).flatMap((e) =>
    e.kind === 'line' ? [{ a: pt(e.startPointId), b: pt(e.endPointId) }] : [],
  );
}

async function drawTriangle(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('rail-tool-sketch.line').click();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 160, dy: 0 });
  await driver.tap({ dx: 0, dy: -120 });
  await driver.tap({ dx: 0, dy: 0 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.line').click();
  await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');
}

async function drawRectangle(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.rect').click();
}

async function backToSketch(page: Page): Promise<void> {
  await page.getByTestId('mode-sketch').click();
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Top/);
}

test.describe('sketch to extruded solid', () => {
  test('dragging a sketch node after Extrude rebuilds the solid', async ({ page }, testInfo) => {
    const { driver, harness } = await setup(page, testInfo);
    try {
      await drawTriangle(page, driver);
      await extrudeApply(page);
      await expectVolumes(harness, [0.5 * 40 * 30 * 10]);
      await backToSketch(page);
      // Select the (40, 0) corner, then drag it out to (60, 0).
      await driver.tap({ dx: 160, dy: 0 });
      await driver.drag({ dx: 160, dy: 0 }, { dx: 240, dy: 0 }, 10);
      await expect
        .poll(async () => sketchLines(await harness.readDocument()).some((l) => l.b[0] === 60))
        .toBe(true);
      await expectVolumes(harness, [0.5 * 60 * 30 * 10]);
    } finally {
      await driver.dispose();
    }
  });

  test('undoing the last Extrude and New project clear the solid', async ({ page }, testInfo) => {
    const { driver, harness } = await setup(page, testInfo);
    try {
      await drawRectangle(page, driver);
      await extrudeApply(page);
      await expectVolumes(harness, [30 * 20 * 10]);
      await expectSolidCount(page, 1);

      await page.getByTestId('rail-undo').click();
      await expect.poll(async () => featureCount(await harness.readDocument())).toBe(0);
      await expectVolumes(harness, []);
      await expectSolidCount(page, 0);

      await page.getByTestId('rail-redo').click();
      await expectVolumes(harness, [30 * 20 * 10]);
      await expectSolidCount(page, 1);

      await page.getByTestId('bottom-files').click();
      await page.getByTestId('files-new-project').click();
      await expect.poll(async () => featureCount(await harness.readDocument())).toBe(0);
      await expectVolumes(harness, []);
      await expectSolidCount(page, 0);
    } finally {
      await driver.dispose();
    }
  });

  test('a line started on an existing line makes a T-stem', async ({ page }, testInfo) => {
    const { driver, harness } = await setup(page, testInfo);
    try {
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 160, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      // Start on the first line's midpoint (20, 0), next to its H glyph, and go up 20 mm.
      await driver.tap({ dx: 80, dy: 0 });
      await driver.tap({ dx: 80, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();
      await expect
        .poll(async () => sketchLines(await harness.readDocument()))
        .toContainEqual({ a: [20, 0], b: [20, 20] });

      // A second stem on a line that already has a stem, after another unrelated line.
      await driver.tap({ dx: 0, dy: -120 });
      await driver.tap({ dx: 160, dy: -120 });
      await page.getByTestId('tool-popup-apply').click();
      await driver.tap({ dx: 80, dy: -120 });
      await driver.tap({ dx: 80, dy: -100 });
      await page.getByTestId('tool-popup-apply').click();
      await expect
        .poll(async () => sketchLines(await harness.readDocument()))
        .toContainEqual({ a: [20, 30], b: [20, 25] });
      expect(sketchLines(await harness.readDocument())).toHaveLength(4);
    } finally {
      await driver.dispose();
    }
  });

  test('Back to Sketch after Extrude shows the flat sketch view', async ({ page }, testInfo) => {
    const { driver, harness } = await setup(page, testInfo);
    try {
      await drawRectangle(page, driver);
      await extrudeApply(page);
      await expectVolumes(harness, [30 * 20 * 10]);
      await expect(page.getByTestId('world-view-canvas')).toBeVisible();

      await backToSketch(page);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      await expect(page.getByTestId('world-view-canvas')).toBeHidden();
      await page.getByTestId('view-cube-look-at').click();
      await expect(page.getByTestId('world-view-canvas')).toBeHidden();

      // The 3D view still comes back when switching back to Part mode.
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('world-view-canvas')).toBeVisible();
    } finally {
      await driver.dispose();
    }
  });

  test('.3da round trip of a sketch + Extrude project rebuilds the same solid', async ({
    page,
  }, testInfo) => {
    const { driver, harness } = await setup(page, testInfo);
    try {
      await drawTriangle(page, driver);
      await extrudeApply(page);
      await expectVolumes(harness, [0.5 * 40 * 30 * 10]);
      const before = await harness.readDocument();

      await page.getByTestId('bottom-files').click();
      const download = page.waitForEvent('download');
      await page.getByTestId('files-export-3da').click();
      const archivePath = testInfo.outputPath('triangle-prism.3da');
      await (await download).saveAs(archivePath);

      if (!(await page.getByTestId('files-menu').isVisible())) {
        await page.getByTestId('bottom-files').click();
      }
      await page.getByTestId('files-new-project').click();
      await expectVolumes(harness, []);
      await expectSolidCount(page, 0);

      await page.getByTestId('file-open-input').setInputFiles(archivePath);
      await expect.poll(async () => featureCount(await harness.readDocument())).toBe(1);
      const after = await harness.readDocument();
      const comp = (doc: Doc) => doc.nodes[doc.activeComponentId];
      const features = (doc: Doc) => {
        const c = comp(doc);
        return c?.kind === 'component' ? c.features : [];
      };
      expect(features(after)).toEqual(features(before));
      const sketchId = features(before)[0]?.sketchId ?? '';
      const sk = (doc: Doc) => {
        const node = doc.nodes[sketchId];
        return node?.kind === 'sketch'
          ? { entities: node.entities, constraints: node.constraints, dims: node.dimensions }
          : null;
      };
      expect(sk(after)).not.toBeNull();
      expect(sk(after)).toEqual(sk(before));
      // The solid comes from a fresh rebuild of the reopened file, not from leftover meshes.
      await expectVolumes(harness, [0.5 * 40 * 30 * 10]);
      await expectSolidCount(page, 1);
    } finally {
      await driver.dispose();
    }
  });
});
