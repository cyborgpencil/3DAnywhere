import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import { projectWorldToScreen } from '@3da/render';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  gotoApp,
  resolveAppEntryPath,
  type HarnessClient,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

function urlWithFlag(flagValue?: '0' | '1'): string {
  const base = resolveAppEntryPath();
  const parsed = new URL(base, 'https://placeholder.local');
  parsed.searchParams.set('3da-test', '1');
  if (flagValue !== undefined) {
    parsed.searchParams.set('flag-parametricDagTopo', flagValue);
  }
  return `${parsed.pathname}${parsed.search}`;
}

function componentFeatures(doc: ProjectDocument) {
  const comp = doc.nodes[doc.activeComponentId];
  return comp?.kind === 'component' ? comp.features : [];
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function tapCanvasPoint(
  page: Page,
  testInfo: TestInfo,
  clientX: number,
  clientY: number,
): Promise<void> {
  if (testInfo.project.name === 'inner-screen-touch') {
    await page.touchscreen.tap(clientX, clientY);
  } else {
    await page.mouse.click(clientX, clientY);
  }
}

async function seedBoxAndHole(page: Page, harness: HarnessClient, testInfo: TestInfo) {
  const driver = await createInputDriver(page, testInfo);
  try {
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -65, dy: 45 });
    await driver.tap({ dx: 65, dy: -45 });
    await page.getByTestId('tool-popup-apply').click();

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await waitForKernel(page);
    await expect(page.getByTestId('extrude-apply')).toBeEnabled({ timeout: 60_000 });
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expect
      .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
        timeout: 60_000,
      })
      .toBe(1);
  } finally {
    await driver.dispose();
  }

  const snap = await harness.readHarnessState();
  const shape = snap.model?.shapes[0];
  const box = await page.getByTestId('world-view-canvas').boundingBox();
  if (!shape || !box) throw new Error('Expected extruded shape and canvas');
  const b = shape.boundingBoxMm;
  const pt = projectWorldToScreen(
    { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: b.max.z },
    snap.camera,
    { width: box.width, height: box.height },
  );

  await page.getByTestId('rail-part-hole').click();
  await expect(page.getByTestId('hole-panel')).toBeVisible();
  await tapCanvasPoint(page, testInfo, box.x + pt.x, box.y + pt.y);
  await expect(page.getByTestId('hole-apply')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('hole-apply').click();
  await expect(page.getByTestId('hole-panel')).toHaveCount(0);

  const feats = componentFeatures(await harness.readDocument());
  const ex = feats.find((f) => f.kind === 'extrude');
  const hole = feats.find((f) => f.kind === 'hole');
  if (!ex || !hole) throw new Error('Expected Extrude and Hole features');
  return { exId: ex.id, holeId: hole.id };
}

test.describe('Parametric DAG and TopoNaming', () => {
  test('shows DAG deps, blocks invalid reorder, survives upstream edit, and surfaces broken-ref Re-pick', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Desktop mouse & touch journey.');
    test.setTimeout(540_000);

    await gotoApp(page, urlWithFlag());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    const { exId, holeId } = await seedBoxAndHole(page, harness, testInfo);
    const volBeforeResize = (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0;

    // 1. Open Features drawer -> verify DAG dep count pill, downstream relation, and Move Up guard.
    await page.getByTestId('rail-features').click();
    await expect(page.getByTestId(`timeline-deps-${exId}`)).toHaveText('1 dep');
    await page.getByTestId(`timeline-name-${exId}`).click();
    await expect(page.getByTestId(`timeline-item-${holeId}`)).toHaveAttribute(
      'data-dag-relation',
      'downstream',
    );
    await expect(page.getByTestId(`timeline-up-${holeId}`)).toBeDisabled();

    // 2. Edit Extrude depth (20 -> 35 mm); Hole survives cleanly with increased volume.
    await page.getByTestId(`timeline-edit-${exId}`).click();
    await expect(page.getByTestId('extrude-panel')).toBeVisible();
    await page.getByTestId('extrude-distance').click();
    const inputKind = testInfo.project.name === 'inner-screen-touch' ? 'touch' : 'mouse';
    await enterNumericValue(page, inputKind, 35, 'done');
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expect
      .poll(async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0, {
        timeout: 60_000,
      })
      .toBeGreaterThan(volBeforeResize * 1.3);

    // 3. Suppress Extrude -> Hole shows Broken badge & Re-pick (crease-safe >=44px on touch).
    await page.getByTestId('rail-features').click();
    await page.getByTestId(`timeline-suppress-${exId}`).click();
    const brokenBadge = page.getByTestId(`timeline-broken-ref-${holeId}`);
    const repickBtn = page.getByTestId(`timeline-repick-${holeId}`);
    await expect(brokenBadge).toBeVisible({ timeout: 60_000 });
    await expect(brokenBadge).toContainText(/Broken (body|face)/);
    await expect(repickBtn).toBeVisible();

    if (testInfo.project.name === 'inner-screen-touch') {
      const box = await repickBtn.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(376);
      }
    }

    await repickBtn.click();
    await expect(page.getByTestId('hole-panel')).toBeVisible();
  });

  test('hides DAG pills and reorder guard when flag-parametricDagTopo=0', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop flag opt-out check.');
    test.setTimeout(540_000);

    await gotoApp(page, urlWithFlag('0'));
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    const { exId, holeId } = await seedBoxAndHole(page, harness, testInfo);
    await page.getByTestId('rail-features').click();
    await expect(page.getByTestId(`timeline-deps-${exId}`)).toHaveCount(0);
    await expect(page.getByTestId(`timeline-up-${holeId}`)).toBeEnabled();
  });
});
