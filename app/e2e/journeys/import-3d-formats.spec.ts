import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, type HarnessClient } from '../drivers';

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
import {
  buildSample3mf,
  buildSampleGlb,
  buildSampleGltf,
  buildSampleIges,
  buildSampleObj,
  buildSamplePly,
  buildSampleStep,
  buildSampleStl,
} from './import3dFixtures';

const SHOT_DIR = process.env.IMPORT_SHOTS_DIR ?? '';

type FormatCase = {
  readonly key: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly targetLabel: 'Mesh body' | 'Solid body (OCCT)';
  readonly build: () => Uint8Array;
};

const FORMAT_CASES: readonly FormatCase[] = [
  {
    key: 'stl',
    fileName: 'sample-stl.stl',
    mimeType: 'model/stl',
    targetLabel: 'Mesh body',
    build: buildSampleStl,
  },
  {
    key: 'step',
    fileName: 'sample-step.step',
    mimeType: 'model/step',
    targetLabel: 'Solid body (OCCT)',
    build: () => buildSampleStep(),
  },
  {
    key: 'iges',
    fileName: 'sample-iges.igs',
    mimeType: 'model/iges',
    targetLabel: 'Solid body (OCCT)',
    build: () => buildSampleIges(),
  },
  {
    key: '3mf',
    fileName: 'sample-3mf.3mf',
    mimeType: 'model/3mf',
    targetLabel: 'Mesh body',
    build: buildSample3mf,
  },
  {
    key: 'obj',
    fileName: 'sample-obj.obj',
    mimeType: 'text/plain',
    targetLabel: 'Mesh body',
    build: buildSampleObj,
  },
  {
    key: 'ply',
    fileName: 'sample-ply.ply',
    mimeType: 'application/octet-stream',
    targetLabel: 'Mesh body',
    build: buildSamplePly,
  },
  {
    key: 'gltf',
    fileName: 'sample-gltf.gltf',
    mimeType: 'model/gltf+json',
    targetLabel: 'Mesh body',
    build: buildSampleGltf,
  },
  {
    key: 'glb',
    fileName: 'sample-glb.glb',
    mimeType: 'model/gltf-binary',
    targetLabel: 'Mesh body',
    build: buildSampleGlb,
  },
];

async function openImport3dDialog(page: Page): Promise<void> {
  await page.getByTestId('bottom-files').click();
  await expect(page.getByTestId('files-menu')).toBeVisible();
  await page.getByTestId('files-import-3d').click();
  await expect(page.getByTestId('import-3d-dialog')).toBeVisible();
  await expect(page.getByTestId('import-3d-units')).toHaveValue('mm');
}

async function ensureOutlinerVisible(page: Page): Promise<void> {
  const outliner = page.getByTestId('outliner-panel');
  if ((await outliner.count()) === 0 || !(await outliner.isVisible())) {
    const pull = page.getByTestId('rail-pull-right');
    if (await pull.isVisible()) await pull.click();
  }
  await expect(outliner).toBeVisible();
}

async function saveShotIfRequested(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

async function verifyDesktopFormatCase(
  page: Page,
  harness: HarnessClient,
  item: FormatCase,
): Promise<void> {
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await openImport3dDialog(page);
  await page.getByTestId('import-3d-file-input').setInputFiles({
    name: item.fileName,
    mimeType: item.mimeType,
    buffer: Buffer.from(item.build()),
  });
  await expect(page.getByTestId('import-3d-summary')).toContainText(item.targetLabel);
  await page.getByTestId('import-3d-confirm').click();
  await expect(page.getByTestId('import-3d-dialog')).toBeHidden({ timeout: 120_000 });
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
    timeout: 30_000,
  });
  await ensureOutlinerVisible(page);
  const stem = item.fileName.replace(/\.[^.]+$/, '');
  await expect(page.getByTestId('outliner-panel')).toContainText(stem);
  // Wait briefly for camera fit transition to settle before framing screenshot.
  await page.waitForTimeout(450);
  await saveShotIfRequested(page, `import-${item.key}.png`);
}

test.use({ actionTimeout: 15_000 });

test.describe('File > Import 3D formats (STL, STEP, IGES, 3MF, OBJ, PLY, glTF/GLB)', () => {
  test('desktop: imports all 7 formats with Outliner visibility, units pick, and clear errors', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop import journey.');
    test.setTimeout(240_000);
    const assertClean = attachErrorCollector(page);
    const harness = createHarnessClient(page);
    await gotoApp(page);

    for (const item of FORMAT_CASES) {
      await verifyDesktopFormatCase(page, harness, item);
    }

    // Units selector scales unitless mesh coordinates (e.g., 2x1x1 OBJ in inches -> 50.8x25.4x25.4 mm).
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await openImport3dDialog(page);
    const tinyObj = new TextEncoder().encode(
      'v 0 0 0\nv 2 0 0\nv 2 1 0\nv 0 1 0\nv 0 0 1\nv 2 0 1\nv 2 1 1\nv 0 1 1\nf 1 3 2\nf 5 6 7\n',
    );
    await page.getByTestId('import-3d-file-input').setInputFiles({
      name: 'inch-block.obj',
      mimeType: 'text/plain',
      buffer: Buffer.from(tinyObj),
    });
    await page.getByTestId('import-3d-units').selectOption('in');
    await page.getByTestId('import-3d-confirm').click();
    await expect(page.getByTestId('import-3d-dialog')).toBeHidden();
    await ensureOutlinerVisible(page);
    await expect(page.getByTestId('outliner-panel')).toContainText('inch-block');

    // Unsupported extension & corrupt payload surface inline alerts without uncaught page errors.
    await openImport3dDialog(page);
    await page.getByTestId('import-3d-file-input').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not a 3d model'),
    });
    await expect(page.getByTestId('import-3d-error')).toContainText(/Unsupported/i);
    await expect(page.getByTestId('import-3d-confirm')).toBeDisabled();

    await page.getByTestId('import-3d-file-input').setInputFiles({
      name: 'broken.stl',
      mimeType: 'model/stl',
      buffer: Buffer.from('solid empty\nendsolid empty\n'),
    });
    await page.getByTestId('import-3d-confirm').click();
    await expect(page.getByTestId('import-3d-error')).toBeVisible();
    await page.getByTestId('import-3d-cancel').click();
    await expect(page.getByTestId('import-3d-dialog')).toBeHidden();

    assertClean();
  });

  test('inner-screen: Import 3D dialog stays crease-safe with >= 44 px targets and imports cleanly', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen import journey.');
    test.setTimeout(120_000);
    const assertClean = attachErrorCollector(page);
    const harness = createHarnessClient(page);
    await gotoApp(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await openImport3dDialog(page);
    const dialogBox = await page.getByTestId('import-3d-dialog').boundingBox();
    expect(dialogBox).not.toBeNull();
    expect((dialogBox?.x ?? 0) + (dialogBox?.width ?? 0)).toBeLessThanOrEqual(376);

    for (const id of [
      'import-3d-browse',
      'import-3d-units',
      'import-3d-cancel',
      'import-3d-confirm',
    ]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    await page.getByTestId('import-3d-file-input').setInputFiles({
      name: 'touch-bracket.stl',
      mimeType: 'model/stl',
      buffer: Buffer.from(buildSampleStl()),
    });
    await page.getByTestId('import-3d-confirm').click();
    await expect(page.getByTestId('import-3d-dialog')).toBeHidden({ timeout: 30_000 });
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1');
    assertClean();
  });
});
