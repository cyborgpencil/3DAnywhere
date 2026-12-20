import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { MoveFeature, ProjectDocument } from '@3da/core';
import { createHarnessClient, enterNumericValue, gotoApp, type HarnessClient } from '../drivers';
import { buildSampleStep, buildSampleStl } from './import3dFixtures';

const SHOT_DIR = process.env.IMPORT_MOVE_SHOTS_DIR ?? '';
const KERNEL_WAIT_MS = 480_000;

function attachErrorCollector(page: Page): () => void {
  const errors: string[] = [];
  const onError = (err: Error) => errors.push(`pageerror: ${err.message}`);
  const onConsole = (msg: { type: () => string; text: () => string }) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  };
  page.on('pageerror', onError);
  page.on('console', onConsole);
  return () => {
    page.off('pageerror', onError);
    page.off('console', onConsole);
    expect(errors, 'unexpected console/page errors').toEqual([]);
  };
}

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

function solidMoveRows(doc: ProjectDocument): MoveFeature[] {
  const comp = doc.nodes[doc.activeComponentId];
  const features = comp?.kind === 'component' ? comp.features : [];
  return features.filter((f): f is MoveFeature => f.kind === 'move' && f.targetKind === 'solid');
}

function bodyIdByName(doc: ProjectDocument, name: string): string | null {
  const node = Object.values(doc.nodes).find((n) => n.kind === 'body' && n.name === name);
  return node?.id ?? null;
}

async function import3dFile(
  page: Page,
  fileName: string,
  mimeType: string,
  bytes: Uint8Array,
): Promise<void> {
  await page.getByTestId('bottom-files').click();
  await expect(page.getByTestId('files-menu')).toBeVisible();
  await page.getByTestId('files-import-3d').click();
  await expect(page.getByTestId('import-3d-dialog')).toBeVisible();
  await page.getByTestId('import-3d-file-input').setInputFiles({
    name: fileName,
    mimeType,
    buffer: Buffer.from(bytes),
  });
  await page.getByTestId('import-3d-confirm').click();
  await expect(page.getByTestId('import-3d-dialog')).toBeHidden({ timeout: 60_000 });
}

async function ensureOutlinerVisible(page: Page): Promise<void> {
  const outliner = page.getByTestId('outliner-panel');
  if ((await outliner.count()) === 0 || !(await outliner.isVisible())) {
    const pull = page.getByTestId('rail-pull-right');
    if (await pull.isVisible()) await pull.click();
  }
  await expect(outliner).toBeVisible();
}

async function selectBodyInOutliner(
  page: Page,
  harness: HarnessClient,
  bodyName: string,
): Promise<string> {
  const doc = await harness.readDocument();
  const bodyId = bodyIdByName(doc, bodyName);
  if (!bodyId) throw new Error(`expected body node named ${bodyName}`);
  await ensureOutlinerVisible(page);
  await page.getByTestId(`outliner-name-${bodyId}`).click();
  const close = page.getByTestId('outliner-close');
  if (await close.isVisible()) await close.click();
  return bodyId;
}

async function assertNoMissingSolidBanner(page: Page): Promise<void> {
  await expect(page.locator('[data-testid="status-pill"].status-pill--warn')).toHaveCount(0);
  const bodyText = await page.locator('body').innerText();
  expect(bodyText).not.toContain('That solid is no longer in the model.');
}

async function openNumericField(page: Page, isTouch: boolean, fieldTestId: string): Promise<void> {
  const field = page.getByTestId(fieldTestId);
  if (isTouch) {
    await field.tap();
  } else {
    await field.click();
  }
}

async function setTransformField(
  page: Page,
  isTouch: boolean,
  fieldTestId: string,
  value: string,
  action: 'done' | 'apply',
): Promise<void> {
  await openNumericField(page, isTouch, fieldTestId);
  if (isTouch) {
    await enterNumericValue(page, 'touch', value, 'done');
    if (action === 'apply') await page.getByTestId('move-apply').tap();
  } else {
    await expect(page.getByTestId(`${fieldTestId}-input`)).toBeFocused();
    await enterNumericValue(page, 'mouse', value, action);
  }
}

test.describe('imported body Transform (Move, Rotate, Scale) and Align regression', () => {
  test('moves, rotates, scales, undoes, saves/reopens, and aligns an imported STL mesh body', async ({
    page,
  }, testInfo) => {
    const isTouch = testInfo.project.name === 'inner-screen-touch';
    const tag = isTouch ? 'inner' : 'desktop';
    test.setTimeout(180_000);
    const assertClean = attachErrorCollector(page);
    const harness = createHarnessClient(page);

    await gotoApp(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await import3dFile(page, 'sample-stl.stl', 'model/stl', buildSampleStl());
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
      timeout: 30_000,
    });

    const stlBodyId = await selectBodyInOutliner(page, harness, 'sample-stl');
    await page.getByTestId('rail-move').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();
    await expect(page.getByTestId('move-panel-header')).toContainText('sample-stl');
    await expect(page.getByTestId('move-panel-header')).not.toContainText('Selection');

    // Type X = -8 mm and capture before-commit preview screenshot (cyan ghost shifted).
    await setTransformField(page, isTouch, 'move-x', '-8', 'done');
    await expect(page.getByTestId('move-apply')).toBeEnabled();
    await saveShot(page, `app-imported-move-before-${tag}.png`);

    await page.getByTestId('move-apply').click();
    await expect(page.getByTestId('move-panel')).toBeHidden();
    await assertNoMissingSolidBanner(page);
    await expect(page.getByTestId('toast-bar')).toContainText('Transform applied');
    await saveShot(page, `app-imported-move-after-${tag}.png`);

    const docAfterMove = await harness.readDocument();
    const moves1 = solidMoveRows(docAfterMove);
    expect(moves1).toHaveLength(1);
    expect(moves1[0]?.targetIds).toEqual([stlBodyId]);
    expect(moves1[0]?.deltaMm.x).toBeCloseTo(-8, 4);

    // Rotate Rz = 90 deg on the imported body.
    await selectBodyInOutliner(page, harness, 'sample-stl');
    await page.getByTestId('rail-rotate').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();
    await setTransformField(page, isTouch, 'move-rz', '90', 'apply');
    await expect(page.getByTestId('move-panel')).toBeHidden();
    await assertNoMissingSolidBanner(page);
    await expect(page.getByTestId('toast-bar')).toContainText('Transform applied');

    // Scale 1.5 uniform on the imported body.
    await selectBodyInOutliner(page, harness, 'sample-stl');
    await page.getByTestId('rail-scale').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();
    await setTransformField(page, isTouch, 'move-sx', '1.5', 'apply');
    await expect(page.getByTestId('move-panel')).toBeHidden();
    await assertNoMissingSolidBanner(page);
    await expect(page.getByTestId('toast-bar')).toContainText('Transform applied');

    const docAfterScale = await harness.readDocument();
    expect(solidMoveRows(docAfterScale)).toHaveLength(3);

    // Undo restores the Scale row, leaving Move + Rotate.
    await page.getByTestId('rail-undo').click();
    await expect
      .poll(async () => solidMoveRows(await harness.readDocument()).length, { timeout: 10_000 })
      .toBe(2);

    // Save project via Files menu and reopen via reload to verify persistence of Move rows.
    await page.getByTestId('bottom-files').click();
    await page.getByTestId('files-save').click();
    const saveAsInput = page.getByTestId('file-save-as-input');
    const showSaveAs = await saveAsInput.waitFor({ state: 'visible', timeout: 2_000 }).then(
      () => true,
      () => false,
    );
    if (showSaveAs) {
      await saveAsInput.fill('Imported Move Check');
      await page.getByTestId('file-save-as-apply').click();
      await expect(page.getByTestId('file-save-as-dialog')).toHaveCount(0);
    }
    await expect(page.getByTestId('toast-bar')).toContainText(/Saved/);

    await gotoApp(page);
    await expect
      .poll(async () => (await harness.readHarnessState()).launch.status, { timeout: 30_000 })
      .toBe('ready');
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
      timeout: 30_000,
    });
    const docAfterReload = await harness.readDocument();
    const movesReloaded = solidMoveRows(docAfterReload);
    expect(movesReloaded).toHaveLength(2);
    expect(movesReloaded[0]?.deltaMm.x).toBeCloseTo(-8, 4);

    // Import a second STL body and run Align between the two imported bodies.
    await import3dFile(page, 'sample-target.stl', 'model/stl', buildSampleStl());
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
      timeout: 30_000,
    });
    const targetDoc = await harness.readDocument();
    const targetBodyId = bodyIdByName(targetDoc, 'sample-target');
    if (!targetBodyId) throw new Error('expected body node named sample-target');

    await ensureOutlinerVisible(page);
    await page.getByTestId(`outliner-name-${stlBodyId}`).click();
    await page.getByTestId(`outliner-name-${targetBodyId}`).click({
      modifiers: isTouch ? [] : ['Shift'],
    });
    const outlinerClose = page.getByTestId('outliner-close');
    if (await outlinerClose.isVisible()) await outlinerClose.click();

    if (isTouch) {
      // On touch, verify Align opens cleanly with one selected body without orange error.
      await page.getByTestId('rail-align').click();
      await expect(page.getByTestId('align-panel')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('align-cancel').click();
    } else {
      await page.getByTestId('rail-align').click();
      await expect(page.getByTestId('align-panel')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('align-body-x-max').click();
      await page.getByTestId('align-apply').click();
      await expect(page.getByTestId('align-panel')).toBeHidden();
      await assertNoMissingSolidBanner(page);
      const docAfterAlign = await harness.readDocument();
      expect(solidMoveRows(docAfterAlign).length).toBeGreaterThanOrEqual(3);
    }

    assertClean();
  });

  test('desktop: moves an imported STEP solid body without missing-solid error', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop STEP transform regression.');
    test.setTimeout(KERNEL_WAIT_MS);
    const assertClean = attachErrorCollector(page);
    const harness = createHarnessClient(page);

    await gotoApp(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
      timeout: KERNEL_WAIT_MS,
    });

    await import3dFile(page, 'sample-step.step', 'model/step', buildSampleStep());
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
      timeout: 60_000,
    });

    const stepBodyId = await selectBodyInOutliner(page, harness, 'sample-step');
    await page.getByTestId('rail-move').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();
    await expect(page.getByTestId('move-panel-header')).toContainText('sample-step');
    await setTransformField(page, false, 'move-x', '-8', 'apply');
    await expect(page.getByTestId('move-panel')).toBeHidden();
    await assertNoMissingSolidBanner(page);
    await expect(page.getByTestId('toast-bar')).toContainText('Transform applied');

    const docAfterMove = await harness.readDocument();
    const moves = solidMoveRows(docAfterMove);
    expect(moves).toHaveLength(1);
    expect(moves[0]?.targetIds).toEqual([stepBodyId]);
    expect(moves[0]?.deltaMm.x).toBeCloseTo(-8, 4);

    assertClean();
  });
});
