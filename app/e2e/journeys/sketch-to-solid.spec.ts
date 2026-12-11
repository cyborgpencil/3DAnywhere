// Sketch to extruded solid: regressions found in the 2026-11-30 gap audit.
// Real OCCT worker, real tools, all three input projects. 4 CSS px per mm at the default zoom.
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  type HarnessClient,
  type InputDriver,
  gotoApp,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

type Doc = Awaited<ReturnType<HarnessClient['readDocument']>>;

async function setup(
  page: Page,
  testInfo: TestInfo,
): Promise<{ driver: InputDriver; harness: HarnessClient }> {
  test.setTimeout(600_000);
  await gotoApp(page);
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);
  await harness.waitForSolverReady();
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  return { driver, harness };
}

async function extrudeApply(page: Page): Promise<void> {
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
  await expect(page.getByTestId('extrude-apply')).toBeEnabled();
  await page.getByTestId('extrude-apply').click();
  // Owner decision 2026-12-05: OK applies, closes the panel, and Select is active.
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

/** Polls until the committed model has exactly these volumes (±0.1%), in order. */
async function expectVolumes(harness: HarnessClient, volumes: readonly number[]): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status !== 'ok' || model.shapes.length !== volumes.length) return false;
        return model.shapes.every((shape, i) => {
          const want = volumes[i] ?? 0;
          return Math.abs(shape.volumeMm3 - want) <= Math.max(0.5, want * 0.001);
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
  await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');
}

async function verifyRectWithCircleHole(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
  isDesktopMouse: boolean,
): Promise<void> {
  await harness.reset({ deterministicIds: true, withActiveSketch: true });

  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 120, dy: -80 });
  if (isDesktopMouse) {
    await page.getByTestId('popup-field-width').click();
    await page.keyboard.type('30');
    await page.keyboard.press('Tab');
    await page.keyboard.type('20');
    await page.keyboard.press('Enter');
  } else {
    await page.getByTestId('tool-popup-apply').click();
  }

  await page.getByTestId('rail-tool-sketch.circle').click();
  await driver.tap({ dx: 60, dy: -40 });
  await page.getByTestId('popup-field-diameter').click();
  if (isDesktopMouse) {
    await page.keyboard.type('10');
    await page.keyboard.press('Enter');
  } else {
    await page.getByTestId('numpad-key-1').click();
    await page.getByTestId('numpad-key-0').click();
    await page.getByTestId('numpad-done').click();
    await page.getByTestId('tool-popup-apply').click();
  }

  const region = page.locator('[data-testid^="profile-region-"]');
  await expect(region).toHaveCount(1);
  await expect(region.first()).toHaveAttribute('data-hole-count', '1');
  await expect(region.first()).toHaveAttribute('fill-rule', 'evenodd');

  if (isDesktopMouse) {
    await driver.hover({ dx: 20, dy: -40 });
    await expect(region.first()).toHaveAttribute('data-hovered', 'true');
    await expect(region.first()).toHaveAttribute('fill-opacity', '0.28');
    await driver.hover({ dx: 76, dy: -40 });
    await expect(region.first()).toHaveAttribute('data-hovered', 'false');
    await expect(region.first()).toHaveAttribute('fill-opacity', '0.16');
  }

  const expectedHoledVol = (30 * 20 - Math.PI * 5 * 5) * 10;
  await extrudeApply(page);
  await expectVolumes(harness, [expectedHoledVol]);
  await expectSolidCount(page, 1);
  const shape = (await harness.readHarnessState()).model?.shapes[0];
  expect(shape).toBeDefined();
  if (shape) {
    expect(shape.faceCount).toBe(7);
    const { min, max } = shape.boundingBoxMm;
    expect(max.x - min.x).toBeCloseTo(30, 0);
    expect(max.y - min.y).toBeCloseTo(20, 0);
    expect(max.z - min.z).toBeCloseTo(10, 0);
  }

  if (isDesktopMouse) {
    await page.keyboard.press('Control+z');
    await expectVolumes(harness, []);
    await expectSolidCount(page, 0);
    await page.keyboard.press('Control+y');
    await expectVolumes(harness, [expectedHoledVol]);
    await expectSolidCount(page, 1);
  } else {
    await page.getByTestId('rail-undo').click();
    await expectVolumes(harness, []);
    await expectSolidCount(page, 0);
    await page.getByTestId('rail-redo').click();
    await expectVolumes(harness, [expectedHoledVol]);
    await expectSolidCount(page, 1);
  }
}

async function importSvgRectAndExtrude(page: Page, harness: HarnessClient): Promise<void> {
  await page.getByTestId('bottom-files').click();
  await page.getByTestId('files-new-project').click();
  await expect.poll(async () => featureCount(await harness.readDocument())).toBe(0);
  await page.evaluate(() => {
    Reflect.deleteProperty(window, 'showOpenFilePicker');
  });
  await page.getByTestId('rail-settings').click();
  await expect(page.getByTestId('settings-import-svg')).toBeVisible();
  await expect(page.getByTestId('settings-export-svg')).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('settings-import-svg').click();
  await (await chooser).setFiles('e2e/fixtures/rect-30x20.svg');
  await expect(page.getByTestId('svg-import-dialog')).toBeVisible();
  await page.getByTestId('svg-import-apply').click();
  await expect(page.getByTestId('toast-bar')).toContainText('1 shape imported');
  await extrudeApply(page);
  await expectVolumes(harness, [30 * 20 * 10]);
}

test.describe('sketch to extruded solid', () => {
  test('dragging a sketch node rebuilds the solid and .3da round trip rebuilds the same solid', async ({
    page,
  }, testInfo) => {
    const { driver, harness } = await setup(page, testInfo);
    try {
      await drawTriangle(page, driver);
      await extrudeApply(page);
      await expectVolumes(harness, [0.5 * 40 * 30 * 10]);

      await page.getByTestId('mode-dropdown').click();

      await page.getByTestId('mode-sketch').click();
      await page.getByTestId('bottom-ctx-action-0').click();
      await page.getByTestId('view-cube-face-top').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Top/);
      // Select the (40, 0) corner, then drag it out to (60, 0).
      await driver.tap({ dx: 160, dy: 0 });
      await driver.drag({ dx: 160, dy: 0 }, { dx: 240, dy: 0 }, 10);
      await expect
        .poll(async () => sketchLines(await harness.readDocument()).some((l) => l.b[0] === 60))
        .toBe(true);
      await expectVolumes(harness, [0.5 * 60 * 30 * 10]);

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
      const features = (doc: Doc) => {
        const c = doc.nodes[doc.activeComponentId];
        return c?.kind === 'component' ? c.features : [];
      };
      expect(features(after)).toEqual(features(before));
      const firstFeature = features(before)[0];
      const sketchId =
        firstFeature && (firstFeature.kind === 'extrude' || firstFeature.kind === 'cut')
          ? firstFeature.sketchId
          : '';
      const sk = (doc: Doc) => {
        const node = doc.nodes[sketchId];
        return node?.kind === 'sketch'
          ? { entities: node.entities, constraints: node.constraints, dims: node.dimensions }
          : null;
      };
      expect(sk(after)).not.toBeNull();
      expect(sk(after)).toEqual(sk(before));
      // The solid comes from a fresh rebuild of the reopened file, not from leftover meshes.
      await expectVolumes(harness, [0.5 * 60 * 30 * 10]);
      // Reopened file keeps the rebuilt body ghosted in Sketch, then shows it solid in Part.
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-ghost-solids',
        '1',
        {
          timeout: 60_000,
        },
      );
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expectSolidCount(page, 1);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-ghost-solids', '0');

      await verifyRectWithCircleHole(
        page,
        driver,
        harness,
        testInfo.project.name === 'desktop-mouse',
      );
      if (testInfo.project.name === 'desktop-mouse') {
        await importSvgRectAndExtrude(page, harness);
      }
    } finally {
      await driver.dispose();
    }
  });
});
