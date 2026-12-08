import { expect, test, type Page } from '@playwright/test';
import type { ExtrudeFeature, SplitFeature } from '@3da/core';
import { createHarnessClient, createInputDriver, gotoApp, type InputDriver } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function drawRect(
  page: Page,
  driver: InputDriver,
  p1: { dx: number; dy: number },
  p2: { dx: number; dy: number },
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap(p1);
  await driver.tap(p2);
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.rect').click();
}

test.describe('Sketch & Part batch B4 (spb-04 all sketches & edges, spb-05 Split smart defaults)', () => {
  test('spb-04: Part Extrude opens on All visible sketches (2), extrudes both separately, and Edges filter picks 1 closed edge', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    test.setTimeout(90_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, info);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      // Sketch 1 (left rectangle) + Sketch 2 (right rectangle) on XY plane.
      await drawRect(page, driver, { dx: -140, dy: 40 }, { dx: -60, dy: -40 });
      await page.getByTestId('rail-new-sketch').click();
      await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
      await page.getByTestId('new-sketch-plane-xy').click();
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
      await drawRect(page, driver, { dx: 60, dy: 40 }, { dx: 140, dy: -40 });

      // Switch to Part mode without selecting a sketch and open Extrude.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();

      const sketchSelect = page.getByTestId('extrude-sketch-select');
      await expect(sketchSelect).toHaveValue('__all_visible__');
      await expect(sketchSelect.locator('option[value="__all_visible__"]')).toContainText(
        'All visible sketches (2)',
      );

      // Apply -> creates 2 separate Extrude features + 2 bodies, hides both sketches.
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(2);

      const docAfter = await harness.readDocument();
      const comp = docAfter.nodes[docAfter.activeComponentId];
      const feats =
        comp?.kind === 'component'
          ? comp.features.filter((f): f is ExtrudeFeature => f.kind === 'extrude')
          : [];
      expect(feats).toHaveLength(2);
      expect(feats[0]?.sketchId).not.toBe(feats[1]?.sketchId);

      // Single Undo reverts both Extrude features & restores both visible sketches.
      await page.getByTestId('rail-undo').click();
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? -1, {
          timeout: 60_000,
        })
        .toBe(0);

      // Edges filter (`extrude-filter-curves`, labeled "Edges") lets user pick an individual edge.
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-filter-curves')).toContainText('Edges');
      const firstSketchId = feats[0]?.sketchId ?? '';
      await sketchSelect.selectOption(firstSketchId);
      await page.getByTestId('extrude-filter-curves').click();
      await expect(page.getByTestId('extrude-apply')).toBeDisabled();

      // Hover/click the top edge of the closed Sketch 1 rectangle in the 3D overlay.
      const edgePath = page.getByTestId('extrude-curves').locator('path').first();
      await expect(edgePath).toBeVisible();
      const d = (await edgePath.getAttribute('d')) ?? '';
      const coords = [...d.matchAll(/[-+]?\d*\.?\d+/g)].map((m) => Number(m[0]));
      if (coords.length < 4) throw new Error(`Expected line coordinates in path "${d}"`);
      const midX = ((coords[0] ?? 0) + (coords[2] ?? 0)) / 2;
      const midY = ((coords[1] ?? 0) + (coords[3] ?? 0)) / 2;
      await page.mouse.click(midX, midY);

      await expect(page.getByTestId('extrude-picked-count')).toContainText('1 of 4');
      await expect(page.getByTestId('extrude-apply')).toBeEnabled();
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
  });

  test('spb-05: Part > Split defaults to visible closed Sketch (or selected Face) and splits solid', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    test.setTimeout(90_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, info);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      // Build centered box from Sketch 1.
      await drawRect(page, driver, { dx: -80, dy: 60 }, { dx: 80, dy: -60 });
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await page.getByTestId('extrude-apply').click();
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(1);

      // Select top face of box (switch selection mode to Face), then open Split -> defaults to Face pre-populated.
      await page.getByTestId('select-mode-face').click();
      const canvas = page.getByTestId('world-view-canvas');
      const box = await canvas.boundingBox();
      if (!box) throw new Error('world-view-canvas missing boundingBox');
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 - 25);
      await page.keyboard.press('x');
      await expect(page.getByTestId('split-panel')).toBeVisible();
      await expect(page.getByTestId('split-tool-face')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('split-face-value')).not.toContainText('Click a planar face');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('split-panel')).toHaveCount(0);

      // Clear selection and create visible closed Sketch 2 crossing right half of the box.
      await page.mouse.click(box.x + 12, box.y + 12);
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-sketch').click();
      await page.getByTestId('rail-new-sketch').click();
      await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
      await page.getByTestId('new-sketch-plane-xy').click();
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
      await drawRect(page, driver, { dx: 0, dy: 80 }, { dx: 120, dy: -80 });
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();

      // Open Split -> defaults to visible closed Sketch 2 and splits into Outside + Inside.
      await page.keyboard.press('x');
      await expect(page.getByTestId('split-panel')).toBeVisible();
      await expect(page.getByTestId('split-tool-sketch')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('split-apply')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('split-apply').click();
      await expect(page.getByTestId('split-panel')).toHaveCount(0, { timeout: 60_000 });
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(2);

      const doc = await harness.readDocument();
      const comp = doc.nodes[doc.activeComponentId];
      const split =
        comp?.kind === 'component'
          ? comp.features.find((f): f is SplitFeature => f.kind === 'split')
          : undefined;
      expect(split?.tool.kind).toBe('sketch');
      if (split?.tool.kind === 'sketch') {
        expect(doc.nodes[split.tool.sketchId]?.visible).toBe(false);
      }
    } finally {
      await driver.dispose();
    }
  });
});
