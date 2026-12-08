// Part-mode 2-point Measure with the saved-measurements list (frame spb2-09, design/measure).
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { projectWorldToScreen } from '@3da/render';
import { gotoApp, createHarnessClient, createInputDriver, type HarnessClient } from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

const KERNEL_WAIT_MS = 480_000;

type Vec3 = { readonly x: number; readonly y: number; readonly z: number };
type Box3 = { readonly min: Vec3; readonly max: Vec3 };

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function extrude60x40x10Box(
  page: Page,
  harness: HarnessClient,
  testInfo: TestInfo,
): Promise<void> {
  await gotoApp(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  const driver = await createInputDriver(page, testInfo);
  try {
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -120, dy: 80 });
    await driver.tap({ dx: 120, dy: -80 });
    await page.getByTestId('tool-popup-apply').click();
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await waitForKernel(page);
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expect
      .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
        timeout: 60_000,
      })
      .toBe(1);
    await settledCamera(() => harness.readHarnessState());
  } finally {
    await driver.dispose();
  }
}

/** Screen position of a box vertex, nudged 3 px toward the box centre so the ray still hits the body. */
async function vertexClickPoint(
  page: Page,
  harness: HarnessClient,
  pick: (box: Box3) => Vec3,
): Promise<{ readonly x: number; readonly y: number }> {
  const snap = await harness.readHarnessState();
  const shape = snap.model?.shapes[0];
  const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
  if (!shape || !canvasBox) throw new Error('missing extruded shape or world-view-canvas');
  const view = { width: canvasBox.width, height: canvasBox.height };
  const box = shape.boundingBoxMm;
  const vertex = projectWorldToScreen(pick(box), snap.camera, view);
  const centre = projectWorldToScreen(
    {
      x: (box.min.x + box.max.x) / 2,
      y: (box.min.y + box.max.y) / 2,
      z: (box.min.z + box.max.z) / 2,
    },
    snap.camera,
    view,
  );
  const len = Math.hypot(centre.x - vertex.x, centre.y - vertex.y) || 1;
  return {
    x: canvasBox.x + vertex.x + ((centre.x - vertex.x) / len) * 3,
    y: canvasBox.y + vertex.y + ((centre.y - vertex.y) / len) * 3,
  };
}

const topSW = (b: Box3): Vec3 => ({ x: b.min.x, y: b.min.y, z: b.max.z });
const topNE = (b: Box3): Vec3 => ({ x: b.max.x, y: b.max.y, z: b.max.z });
const topNW = (b: Box3): Vec3 => ({ x: b.min.x, y: b.max.y, z: b.max.z });
const topSE = (b: Box3): Vec3 => ({ x: b.max.x, y: b.min.y, z: b.max.z });

async function clickVertices(
  page: Page,
  harness: HarnessClient,
  a: (b: Box3) => Vec3,
  b: (b: Box3) => Vec3,
): Promise<void> {
  const pa = await vertexClickPoint(page, harness, a);
  await page.mouse.click(pa.x, pa.y);
  await expect(page.getByTestId('measure-two-point-node')).toHaveCount(1);
  const pb = await vertexClickPoint(page, harness, b);
  await page.mouse.click(pb.x, pb.y);
  await expect(page.getByTestId('measure-two-point-node')).toHaveCount(2);
}

/** Reads `projects/<id>/workspace.json` from OPFS (null until the debounced write lands). */
async function storedMeasurementCount(page: Page, projectId: string): Promise<number> {
  return page.evaluate(async (id) => {
    try {
      const root = await navigator.storage.getDirectory();
      const appRoot = await root.getDirectoryHandle('3da');
      const dir = await (await appRoot.getDirectoryHandle('projects')).getDirectoryHandle(id);
      const file = await (await dir.getFileHandle('workspace.json')).getFile();
      const parsed = JSON.parse(await file.text()) as {
        readonly workspace?: { readonly measurements?: readonly unknown[] };
      };
      return parsed.workspace?.measurements?.length ?? 0;
    } catch {
      return 0;
    }
  }, projectId);
}

test.describe('Part-mode 2-point Measure with saved list', () => {
  test('desktop: picks two vertices, saves, hides, deletes, and keeps the list across mode switch and reload', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(600_000);
    const harness = createHarnessClient(page);
    await extrude60x40x10Box(page, harness, testInfo);
    const beforeDoc = JSON.stringify(await harness.readDocument());
    const canUndoBefore = await page.getByTestId('rail-undo').isEnabled();

    // Opening Measure shows the card in Auto mode; Auto keeps its edge/face behaviour.
    await page.keyboard.press('m');
    const card = page.getByTestId('measure-card');
    await expect(card).toBeVisible();
    await expect(page.getByTestId('measure-mode-auto')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('measure-list')).toContainText('None saved yet');

    // 2 points: snap chips (vertex, midpoint, edge on; grid off) and the point A prompt.
    await page.getByTestId('measure-mode-two-point').click();
    await expect(page.getByTestId('measure-mode-two-point')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    for (const chip of ['vertex', 'midpoint', 'edge']) {
      await expect(page.getByTestId(`measure-snap-${chip}`)).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    }
    await expect(page.getByTestId('measure-snap-grid')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('measure-card-readout')).toContainText('Click point A');
    await expect(page.getByTestId('status-pill')).toContainText('Measure: click point A');
    await expect(page.getByTestId('measure-save')).toBeDisabled();

    // Two vertices of the top face: 60 x 40 mm apart, 72.11 mm in 3D.
    await clickVertices(page, harness, topSW, topNE);
    await expect(page.getByTestId('measure-card-distance')).toHaveText('72.11 mm');
    await expect(page.getByTestId('measure-card-deltas')).toContainText(
      'dX 60.00 \u00b7 dY 40.00 \u00b7 dZ 0.00',
    );
    const overlay = page.getByTestId('measure-two-point-overlay');
    await expect(overlay).toHaveAttribute('data-live', 'true');
    await expect(page.getByTestId('measure-two-point-live-line')).toBeVisible();
    await expect(page.getByTestId('measure-two-point-live-label')).toHaveText('72.11 mm');
    await page.screenshot({ path: testInfo.outputPath('measure-two-point-live-1280x720.png') });

    // Save adds the first row and clears the live pair; the saved line stays drawn.
    await page.getByTestId('measure-save').click();
    await expect(page.getByTestId('measure-row-name-m1')).toHaveText('M1 - 72.11 mm');
    await expect(page.getByTestId('measure-list-count')).toHaveText('1');
    await expect(overlay).toHaveAttribute('data-live', 'false');
    await expect(overlay).toHaveAttribute('data-saved-count', '1');
    await expect(page.getByTestId('measure-two-point-saved-label-m1')).toHaveText(
      'M1 \u00b7 72.11 mm',
    );

    // The eye hides and shows the drawn line; the row stays.
    await page.getByTestId('measure-row-eye-m1').click();
    await expect(page.getByTestId('measure-row-m1')).toHaveAttribute('data-visible', 'false');
    await expect(overlay).toHaveCount(0);
    await page.getByTestId('measure-row-eye-m1').click();
    await expect(page.getByTestId('measure-row-m1')).toHaveAttribute('data-visible', 'true');
    await expect(overlay).toHaveAttribute('data-saved-count', '1');

    // Esc clears a pending point first and keeps Measure armed.
    const pa = await vertexClickPoint(page, harness, topNW);
    await page.mouse.click(pa.x, pa.y);
    await expect(page.getByTestId('measure-two-point-node')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('measure-two-point-node')).toHaveCount(0);
    await expect(page.getByTestId('rail-measure')).toHaveAttribute('aria-pressed', 'true');

    // Delete the first row, then save a second pair: numbering does not reuse M1.
    await page.getByTestId('measure-row-delete-m1').click();
    await expect(page.getByTestId('measure-row-m1')).toHaveCount(0);
    await clickVertices(page, harness, topNW, topSE);
    await page.getByTestId('measure-save').click();
    await expect(page.getByTestId('measure-row-name-m2')).toHaveText('M2 - 72.11 mm');
    await expect(page.getByTestId('measure-list-count')).toHaveText('1');
    await page.screenshot({ path: testInfo.outputPath('measure-two-point-saved-1280x720.png') });

    // The list survives a mode switch.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-sketch').click();
    await expect(page.getByTestId('measure-card')).toHaveCount(0);
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(page.getByTestId('measure-two-point-saved-m2')).toBeVisible();
    await page.keyboard.press('m');
    await expect(page.getByTestId('measure-row-name-m2')).toHaveText('M2 - 72.11 mm');
    expect(await page.getByTestId('rail-undo').isEnabled()).toBe(canUndoBefore);

    // ... and a reload, through the workspace autosave.
    await harness.saveAcknowledged();
    const doc = await harness.readDocument();
    await expect.poll(() => storedMeasurementCount(page, doc.id), { timeout: 15_000 }).toBe(1);
    await page.reload();
    await waitForKernel(page);
    await expect(page.getByTestId('measure-two-point-saved-m2')).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press('m');
    await expect(page.getByTestId('measure-row-name-m2')).toHaveText('M2 - 72.11 mm');
    await expect(page.getByTestId('measure-list-count')).toHaveText('1');

    // Clear all empties the list; Measure adds no undo entry and leaves the document alone.
    await page.getByTestId('measure-clear-all').click();
    await expect(page.getByTestId('measure-list')).toContainText('None saved yet');
    await expect(page.getByTestId('measure-two-point-overlay')).toHaveCount(0);
    expect(await page.getByTestId('rail-undo').isEnabled()).toBe(false);
    expect(JSON.stringify(await harness.readDocument())).toBe(beforeDoc);
  });
});
