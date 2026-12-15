import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import { projectWorldToScreen } from '@3da/render';
import {
  createHarnessClient,
  createInputDriver,
  type HarnessClient,
  type InputDriver,
  gotoApp,
} from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

function bodyNodeIds(doc: ProjectDocument): readonly string[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  return comp.childIds.filter((id) => doc.nodes[id]?.kind === 'body');
}

function booleanFeatures(doc: ProjectDocument) {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  return comp.features.filter((f) => f.kind === 'boolean');
}

async function drawAndExtrudeRect(
  page: Page,
  driver: InputDriver,
  p1: { readonly dx: number; readonly dy: number },
  p2: { readonly dx: number; readonly dy: number },
  createNewBody: boolean,
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap(p1);
  await driver.tap(p2);
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.rect').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  if (createNewBody && (await page.getByTestId('extrude-op-new').isVisible())) {
    await page.getByTestId('extrude-op-new').click();
  }
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

async function addSecondSketch(page: Page): Promise<void> {
  await page.getByTestId('bottom-tab-add').click();
  await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
  await page.getByTestId('new-sketch-plane-xy').click();
  await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
}

function featureNames(doc: ProjectDocument): string[] {
  const comp = doc.nodes[doc.activeComponentId];
  return comp?.kind === 'component' ? comp.features.map((f) => f.name) : [];
}

async function shapeVolumes(harness: HarnessClient): Promise<number[]> {
  return ((await harness.readHarnessState()).model?.shapes ?? [])
    .map((s) => Math.round(s.volumeMm3))
    .sort((a, b) => a - b);
}

/** Opens Boolean with B and picks the first two bodies (target, then tool) from the Outliner. */
async function openAndPick(page: Page, harness: HarnessClient): Promise<void> {
  const [target, tool] = bodyNodeIds(await harness.readDocument());
  await page.keyboard.press('b');
  await expect(page.getByTestId('boolean-panel')).toBeVisible();
  await page.getByTestId(`outliner-name-${target ?? ''}`).click();
  await page.getByTestId(`outliner-name-${tool ?? ''}`).click();
}

/** Draws two 30 x 20 x 10 mm boxes (6000 mm^3 each); `gapPx` shifts the second one right of the first. */
async function twoBoxes(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
  secondX: { readonly from: number; readonly to: number },
): Promise<void> {
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  await waitForKernel(page);
  await drawAndExtrudeRect(page, driver, { dx: 0, dy: 0 }, { dx: 120, dy: -80 }, false);
  await addSecondSketch(page);
  await drawAndExtrudeRect(
    page,
    driver,
    { dx: secondX.from, dy: 0 },
    { dx: secondX.to, dy: -80 },
    true,
  );
  await expect.poll(() => shapeVolumes(harness), { timeout: 60_000 }).toEqual([6000, 6000]);
  await page.getByTestId('rail-pull-right').click();
  await expect(page.getByTestId('outliner-panel')).toBeVisible();
}

test.describe('solid boolean tool journey', () => {
  test('combines two overlapping extruded solids via B shortcut, picks tool, checks timeline row, and undoes', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse Boolean journey');
    test.setTimeout(600_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      // 1. Extrude two overlapping rectangular solids so Boolean becomes enabled.
      await drawAndExtrudeRect(page, driver, { dx: 0, dy: 0 }, { dx: 120, dy: -80 }, false);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
        timeout: 60_000,
      });
      await expect(page.getByTestId('rail-part-boolean')).toBeDisabled();

      await addSecondSketch(page);
      await drawAndExtrudeRect(page, driver, { dx: 60, dy: 0 }, { dx: 180, dy: -80 }, true);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
        timeout: 60_000,
      });
      await expect(page.getByTestId('rail-part-boolean')).toBeEnabled();

      // 2. Open Outliner, press B for Boolean, pick Target and Tool bodies, apply with OK.
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      const [body1Id, body2Id] = bodyNodeIds(await harness.readDocument());
      expect(body1Id).toBeDefined();
      expect(body2Id).toBeDefined();

      await page.keyboard.press('b');
      await expect(page.getByTestId('boolean-panel')).toBeVisible();
      await expect(page.getByTestId('boolean-apply')).toBeDisabled();

      await page.getByTestId(`outliner-name-${body1Id ?? ''}`).click();
      await expect(page.getByTestId('boolean-target-chip')).toBeVisible();
      await page.getByTestId(`outliner-name-${body2Id ?? ''}`).click();
      await expect(page.getByTestId('boolean-apply')).toBeEnabled();
      await page.getByTestId('boolean-apply').click();
      await expect(page.getByTestId('boolean-panel')).toHaveCount(0);

      // 3. Verify 1 combined solid and Boolean 1 row in Features timeline, then Undo back to 2 bodies.
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
        timeout: 60_000,
      });
      const afterApply = await harness.readDocument();
      const bools = booleanFeatures(afterApply);
      expect(bools).toHaveLength(1);
      expect(bools[0]?.name).toBe('Boolean 1');
      const boolId = bools[0]?.id ?? '';

      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId(`timeline-item-${boolId}`)).toBeVisible();

      await page.keyboard.press('Control+z');
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
        timeout: 60_000,
      });
      expect(booleanFeatures(await harness.readDocument())).toHaveLength(0);
    } finally {
      await driver.dispose();
    }
  });
  test('panel v2: whole-result preview, Esc discards, Enter applies and returns to Select, double-click re-edits Join, Cut and Intersect', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(600_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      // Two boxes overlapping by 15 x 20 x 10 mm = 3000 mm^3: Join 9000, Cut 3000, Intersect 3000.
      await twoBoxes(page, driver, harness, { from: 60, to: 180 });
      const canvas = page.getByTestId('world-view-canvas');
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');

      // Opening and picking previews the whole Join result see-through over the unchanged bodies.
      await openAndPick(page, harness);
      await expect(page.getByTestId('boolean-apply')).toBeEnabled();
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
      await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '1', { timeout: 60_000 });
      expect(await shapeVolumes(harness)).toEqual([6000, 6000]);

      // Esc discards: panel closes, overlay gone, no Boolean row, both bodies untouched.
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('boolean-panel')).toHaveCount(0);
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
      await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '0');
      expect(featureNames(await harness.readDocument())).toEqual(['Extrude 1', 'Extrude 2']);
      expect(await shapeVolumes(harness)).toEqual([6000, 6000]);

      // Enter applies one Join (the picks left the focus on the Outliner; the panel takes it back).
      await openAndPick(page, harness);
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('boolean-panel')).toHaveCount(0, { timeout: 60_000 });
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
      await expect.poll(() => shapeVolumes(harness), { timeout: 60_000 }).toEqual([9000]);
      expect(featureNames(await harness.readDocument())).toEqual([
        'Extrude 1',
        'Extrude 2',
        'Boolean 1',
      ]);
      const doc = await harness.readDocument();
      const comp = doc.nodes[doc.activeComponentId];
      const boolId = comp?.kind === 'component' ? comp.features[2]?.id : undefined;
      if (!boolId) throw new Error('missing Boolean 1');

      // Double-click the Boolean row re-edits it: Join is selected and the whole result previews.
      const openRow = async (): Promise<void> => {
        if (!(await page.getByTestId('timeline-strip').isVisible())) {
          await page.getByTestId('rail-features').click();
        }
        await page.getByTestId(`timeline-item-${boolId}`).dblclick();
        await expect(page.getByTestId('boolean-panel')).toBeVisible();
      };
      await openRow();
      await expect(page.getByTestId('boolean-op-union')).toHaveAttribute('aria-pressed', 'true');
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });

      // Switching to Intersect previews, Esc keeps the stored Join row untouched.
      await page.getByTestId('boolean-op-intersect').click();
      await expect(page.getByTestId('boolean-apply')).toBeEnabled();
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('boolean-panel')).toHaveCount(0);
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
      expect(await shapeVolumes(harness)).toEqual([9000]);
      expect(featureNames(await harness.readDocument())).toHaveLength(3);

      // Double-click the combined body in the 3D view re-edits the Boolean too (not the Extrude under it).
      await settledCamera(() => harness.readHarnessState());
      const snap = await harness.readHarnessState();
      const bb = snap.model?.shapes[0]?.boundingBoxMm;
      const box = await canvas.boundingBox();
      if (!bb || !box) throw new Error('missing shape or world-view-canvas');
      const at = projectWorldToScreen(
        { x: (bb.min.x + bb.max.x) / 2, y: (bb.min.y + bb.max.y) / 2, z: bb.max.z },
        snap.camera,
        { width: box.width, height: box.height },
      );
      await page.mouse.dblclick(box.x + at.x, box.y + at.y);
      await expect(page.getByTestId('boolean-panel')).toBeVisible();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('boolean-panel')).toHaveCount(0);

      // Cut: re-edit to Subtract, Enter updates the one row (no new row): 6000 - 3000 = 3000 mm^3.
      await openRow();
      await page.getByTestId('boolean-op-subtract').click();
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
      await page.getByTestId('boolean-panel').focus();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('boolean-panel')).toHaveCount(0, { timeout: 60_000 });
      await expect.poll(() => shapeVolumes(harness), { timeout: 60_000 }).toEqual([3000]);
      expect(featureNames(await harness.readDocument())).toHaveLength(3);

      // Intersect: re-edit to Intersect: the common 3000 mm^3.
      await openRow();
      await expect(page.getByTestId('boolean-op-subtract')).toHaveAttribute('aria-pressed', 'true');
      await page.getByTestId('boolean-op-intersect').click();
      await page.getByTestId('boolean-panel').focus();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('boolean-panel')).toHaveCount(0, { timeout: 60_000 });
      await expect.poll(() => shapeVolumes(harness), { timeout: 60_000 }).toEqual([3000]);
      await openRow();
      await expect(page.getByTestId('boolean-op-intersect')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await page.keyboard.press('Escape');

      // Undo reverts only the last edit (Subtract), then the row, back to two bodies.
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      await expect.poll(() => shapeVolumes(harness), { timeout: 60_000 }).toEqual([6000, 6000]);
      expect(featureNames(await harness.readDocument())).toEqual(['Extrude 1', 'Extrude 2']);
    } finally {
      await driver.dispose();
    }
  });

  test('panel v2 Intersect: bodies with no shared volume show a message, no ghost, OK stays disabled and no row is added', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(600_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      // The second box sits clear of the first (no overlap), so Intersect has nothing in common.
      await twoBoxes(page, driver, harness, { from: 200, to: 320 });
      const canvas = page.getByTestId('world-view-canvas');
      await openAndPick(page, harness);
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add', { timeout: 60_000 });
      await page.getByTestId('boolean-op-intersect').click();
      await expect(page.getByTestId('boolean-result')).toContainText('No shared volume', {
        timeout: 60_000,
      });
      await expect(page.getByTestId('boolean-apply')).toBeDisabled();
      await expect(canvas).toHaveAttribute('data-tool-preview', 'none', { timeout: 60_000 });

      // Enter does nothing while OK is disabled; Esc discards and no Boolean row exists.
      await page.getByTestId('boolean-panel').focus();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('boolean-panel')).toBeVisible();
      expect(featureNames(await harness.readDocument())).toEqual(['Extrude 1', 'Extrude 2']);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('boolean-panel')).toHaveCount(0);
      expect(featureNames(await harness.readDocument())).toEqual(['Extrude 1', 'Extrude 2']);
      expect(await shapeVolumes(harness)).toEqual([6000, 6000]);
    } finally {
      await driver.dispose();
    }
  });

  test('picks a parametric object child body row from the Outliner into Boolean without closing the Outliner', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by desktop & touch.');
    test.setTimeout(180_000);
    page.setDefaultTimeout(15_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: false });
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
        timeout: KERNEL_WAIT_MS,
      });

      // 1. Generate a Parametric L-Bracket (produces a param-group + param-body:* Outliner row).
      await page.getByTestId('rail-part-more').click();
      await page.getByTestId('part-more-param-addon').click();
      await expect(page.getByTestId('param-addon-panel')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('param-addon-card-l-bracket').click();
      await page.getByTestId('param-addon-configure').click();
      await page.getByTestId('param-addon-generate').click();
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(1);

      // 2. Add a second overlapping extruded box centered on origin.
      await addSecondSketch(page);
      await drawAndExtrudeRect(page, driver, { dx: -30, dy: 30 }, { dx: 35, dy: -35 }, true);
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(2);

      // 3. Open Outliner and expand the parametric group so param-body:* child row is visible.
      if ((await page.getByTestId('outliner-panel').count()) === 0) {
        await page.getByTestId('rail-pull-right').click();
      }
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      const expandParamBtn = page.getByRole('button', { name: /Expand Parametric L-Bracket/i });
      if (await expandParamBtn.isVisible()) {
        await expandParamBtn.click();
      }
      const paramBodyBtn = page.locator('[data-testid^="outliner-name-param-body:"]').first();
      await expect(paramBodyBtn).toBeVisible();

      // 4. Open Boolean from the left rail and click inside boolean-panel: Outliner must stay open.
      await page.getByTestId('rail-part-boolean').click();
      await expect(page.getByTestId('boolean-panel')).toBeVisible();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      await page.getByTestId('boolean-op-union').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      if ((await page.getByTestId('boolean-target-clear').count()) > 0) {
        await page.getByTestId('boolean-target-clear').click();
        await expect(page.getByTestId('outliner-panel')).toBeVisible();
      }

      // 5. Pick the param-body:* row as Target, then the extruded body as Tool, then Apply.
      await paramBodyBtn.click();
      await expect(page.getByTestId('boolean-target-chip')).toBeVisible();
      const bodies = bodyNodeIds(await harness.readDocument());
      expect(bodies.length).toBeGreaterThanOrEqual(1);
      await page.getByTestId(`outliner-name-${bodies[bodies.length - 1] ?? ''}`).click();
      await expect(page.locator('[data-testid^="boolean-tool-chip-"]').first()).toBeVisible();
      await expect(page.getByTestId('boolean-apply')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('boolean-apply').click();
      await expect(page.getByTestId('boolean-panel')).toHaveCount(0, { timeout: 60_000 });
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(1);
    } finally {
      await driver.dispose();
    }
  });
});
