import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { Feature, ProjectDocument } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  type HarnessClient,
  type InputDriver,
  gotoApp,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

function featuresOf(doc: ProjectDocument): readonly Feature[] {
  const comp = doc.nodes[doc.activeComponentId];
  return comp?.kind === 'component' ? comp.features : [];
}

function sketchIdsOf(doc: ProjectDocument): readonly string[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  return comp.childIds.filter((id) => doc.nodes[id]?.kind === 'sketch');
}

async function setupReady(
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

async function drawRect(
  page: Page,
  driver: InputDriver,
  a: { readonly dx: number; readonly dy: number },
  b: { readonly dx: number; readonly dy: number },
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap(a);
  await driver.tap(b);
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-select').click();
}

async function drawCircle(
  page: Page,
  driver: InputDriver,
  center: { readonly dx: number; readonly dy: number },
  diameterMm: number,
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.circle').click();
  await driver.tap(center);
  await page.getByTestId('popup-field-diameter').click();
  await enterNumericValue(page, driver.kind, diameterMm.toFixed(2), 'done');
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-select').click();
}

async function drawLine(
  page: Page,
  driver: InputDriver,
  a: { readonly dx: number; readonly dy: number },
  b: { readonly dx: number; readonly dy: number },
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.line').click();
  await driver.tap(a);
  await driver.tap(b);
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-select').click();
}

test.describe('Fusion-style Extrude sketch, profile, nested region, and curve selection', () => {
  test('desktop: sketch chooser, Pick 2 of 3 incl. nested hole, source auto-hide, and open Curves filter', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    const { driver, harness } = await setupReady(page, testInfo);
    try {
      // Sketch 1: outer 30x20 rect, nested Ø8 hole inside it, and separate 15x20 rect (3 pickable profiles).
      await drawRect(page, driver, { dx: -60, dy: -40 }, { dx: 60, dy: 40 });
      await drawCircle(page, driver, { dx: -20, dy: 0 }, 8);
      await drawRect(page, driver, { dx: 100, dy: -40 }, { dx: 160, dy: 40 });

      // Sketch 2: two open horizontal lines.
      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
      await drawLine(page, driver, { dx: -60, dy: -40 }, { dx: 60, dy: -40 });
      await drawLine(page, driver, { dx: -60, dy: 40 }, { dx: 60, dy: 40 });

      const sketches = sketchIdsOf(await harness.readDocument());
      expect(sketches).toHaveLength(2);
      const [sketch1 = '', sketch2 = ''] = sketches;

      // Part mode -> Extrude: source sketch stays visible while panel is open (B3).
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
        timeout: KERNEL_WAIT_MS,
      });
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      const canvas = page.getByTestId('world-view-canvas');
      expect(Number(await canvas.getAttribute('data-ghost-lines'))).toBeGreaterThan(0);

      // Switch to Sketch 1 via Sketch dropdown and enter Pick mode.
      await page.getByTestId('extrude-sketch-select').selectOption(sketch1);
      await page.getByTestId('extrude-regions-pick').click();
      await expect(page.getByTestId('extrude-picked-count')).toHaveText('3 of 3 selected');
      await expect(page.locator('[data-testid^="extrude-region-"]')).toHaveCount(3);

      // Remove outer ring chip (wider depth-0 region) so ONLY nested hole + Rect 2 (2 of 3) stay picked!
      const outerLocs = page.locator('[data-testid^="extrude-region-"][data-depth="0"]');
      expect(await outerLocs.count()).toBe(2);
      const outerBoxes = await Promise.all(
        [0, 1].map(async (i) => ({
          id:
            (await outerLocs.nth(i).getAttribute('data-testid'))?.replace('extrude-region-', '') ??
            '',
          box: await outerLocs.nth(i).boundingBox(),
        })),
      );
      outerBoxes.sort((a, b) => (b.box?.width ?? 0) - (a.box?.width ?? 0));
      const ringId = outerBoxes[0]?.id ?? '';
      const rect2Box = outerBoxes[1]?.box;
      if (!ringId || !rect2Box) throw new Error('Expected outer ring ID and Rect 2 box');
      await page.getByTestId(`extrude-picked-remove-${ringId}`).click();
      await expect(page.getByTestId('extrude-picked-count')).toHaveText('2 of 3 selected');

      // Toggle Rect 2 on canvas off then back on to confirm canvas toggle + chip sync.
      await page.mouse.click(rect2Box.x + rect2Box.width / 2, rect2Box.y + rect2Box.height / 2);
      await expect(page.getByTestId('extrude-picked-count')).toHaveText('1 of 3 selected');
      await page.mouse.click(rect2Box.x + rect2Box.width / 2, rect2Box.y + rect2Box.height / 2);
      await expect(page.getByTestId('extrude-picked-count')).toHaveText('2 of 3 selected');

      const profileShot = testInfo.outputPath('issue-b-extrude-profile-pick.png');
      await page.screenshot({ path: profileShot });
      await testInfo.attach('issue-b-extrude-profile-pick.png', {
        path: profileShot,
        contentType: 'image/png',
      });

      // Apply Extrude: verifies only the 2 picked profiles (nested Ø8 hole + 15x20 rect) extruded (~3502.65 mm³)
      // and consumed Sketch 1 hides while unconsumed Sketch 2 (2 lines) remains visible (Item 4).
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect(canvas).toHaveAttribute('data-solid-count', '1', { timeout: 60_000 });
      await expect(canvas).toHaveAttribute('data-ghost-lines', '2');
      const feat1 = featuresOf(await harness.readDocument()).at(-1);
      expect(feat1?.kind).toBe('extrude');
      if (feat1?.kind === 'extrude') {
        expect(feat1.sketchId).toBe(sketch1);
        expect(feat1.profileIds).toHaveLength(2);
      }
      const expectedTwoVol = (Math.PI * 16 + 300) * 10;
      await expect
        .poll(async () => {
          const shapes = (await harness.readHarnessState()).model?.shapes ?? [];
          const vol = shapes.reduce((sum, s) => sum + s.volumeMm3, 0);
          return Math.abs(vol - expectedTwoVol) <= expectedTwoVol * 0.02;
        })
        .toBe(true);

      // Second Extrude: select Sketch 2, Curves filter, remove 1 of 2 curves, set Thickness 2, apply.
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await page.getByTestId('extrude-sketch-select').selectOption(sketch2);
      await expect(page.getByTestId('extrude-filter-curves')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(page.getByTestId('extrude-picked-count')).toHaveText('2 of 2 curves selected');
      await page.locator('[data-testid^="extrude-picked-remove-"]').first().click();
      await expect(page.getByTestId('extrude-picked-count')).toHaveText('1 of 2 curves selected');
      await page.getByTestId('extrude-thickness').click();
      await enterNumericValue(page, driver.kind, '2', 'done');

      // Faces and Bodies filter buttons are enabled now that a body exists.
      await expect(page.getByTestId('extrude-filter-faces')).toBeEnabled();
      await expect(page.getByTestId('extrude-filter-bodies')).toBeEnabled();
      await page.getByTestId('extrude-filter-bodies').click();
      await page.getByTestId('extrude-filter-curves').click();

      const curveShot = testInfo.outputPath('issue-b-extrude-curve-pick.png');
      await page.screenshot({ path: curveShot });
      await testInfo.attach('issue-b-extrude-curve-pick.png', {
        path: curveShot,
        contentType: 'image/png',
      });

      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      const feat2 = featuresOf(await harness.readDocument()).at(-1);
      expect(feat2?.kind).toBe('extrude');
      if (feat2?.kind === 'extrude') {
        expect(feat2.sketchId).toBe(sketch2);
        expect(feat2.curveIds).toHaveLength(1);
      }
    } finally {
      await driver.dispose();
    }
  });

  test('inner-screen-touch: Pick 2 of 3 profiles stays left of crease with >= 44 px targets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen-touch journey.');
    const { driver, harness } = await setupReady(page, testInfo);
    try {
      await drawRect(page, driver, { dx: -80, dy: -40 }, { dx: -20, dy: 40 });
      await drawRect(page, driver, { dx: 0, dy: -40 }, { dx: 60, dy: 40 });
      await drawRect(page, driver, { dx: 80, dy: -40 }, { dx: 140, dy: 40 });

      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
        timeout: KERNEL_WAIT_MS,
      });
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();

      const panelBox = await page.getByTestId('extrude-panel').boundingBox();
      if (!panelBox) throw new Error('Expected extrude-panel boundingBox');
      expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(368);

      const profFilterBox = await page.getByTestId('extrude-filter-profiles').boundingBox();
      expect(profFilterBox?.height ?? 0).toBeGreaterThanOrEqual(44);

      await page.getByTestId('extrude-regions-pick').click();
      await expect(page.getByTestId('extrude-picked-count')).toHaveText('3 of 3 selected');
      const removeBtn = page.locator('[data-testid^="extrude-picked-remove-"]').first();
      const removeBox = await removeBtn.boundingBox();
      expect(removeBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      await removeBtn.click();
      await expect(page.getByTestId('extrude-picked-count')).toHaveText('2 of 3 selected');

      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      const feat = featuresOf(await harness.readDocument()).at(-1);
      expect(feat?.kind).toBe('extrude');
      if (feat?.kind === 'extrude') {
        expect(feat.profileIds).toHaveLength(2);
      }
    } finally {
      await driver.dispose();
    }
  });
});
