import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { env } from 'node:process';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { decodePng, diffRgbaImages, encodePng, type RgbaImage } from '../../tools/frameCheckDiff';
import { createHarnessClient, gotoApp, resolveAppEntryPath } from '../drivers';
import { toBinaryStl } from '../perf/meshFixture';
import { VISUAL_FIXTURE_SCENES, type VisualFixtureScene } from './fixtureScenes';
import { closeSelectOptions, selectOption } from '../drivers/selectOptions';

type VisualRenderStats = {
  readonly drawCount: number;
  readonly pixelRatio: number;
  readonly restingPixelRatio: number;
  readonly isInteracting: boolean;
  readonly antialias: boolean;
};

export type VisualSceneResult = {
  readonly project: string;
  readonly sceneId: string;
  readonly label: string;
  readonly width: number;
  readonly height: number;
  readonly sha256: string;
  readonly hasBaseline: boolean;
  readonly changedPixels: number;
  readonly changedRatio: number;
  readonly matches: boolean;
  readonly diffPath: string | null;
  readonly capturedAt: string;
};

const VISUAL_MAX_DIFF_RATIO = 0.005;
const VISUAL_CHANNEL_TOLERANCE = 2;

function visualEntryUrl(): string {
  const url = new URL(resolveAppEntryPath(), 'http://127.0.0.1');
  if (!url.searchParams.has('3da-test')) {
    url.searchParams.set('3da-test', '1');
  }
  url.searchParams.set('antialias', '0');
  return `${url.pathname}${url.search}`;
}

function countNonFlatBackgroundPixels(image: RgbaImage): number {
  let nonFlat = 0;
  for (let i = 0; i < image.data.length; i += 4) {
    const r = image.data[i] ?? 0;
    const g = image.data[i + 1] ?? 0;
    const b = image.data[i + 2] ?? 0;
    if (r > 60 || g > 64 || b > 68) {
      nonFlat += 1;
    }
  }
  return nonFlat;
}

async function readRenderStats(canvas: Locator): Promise<VisualRenderStats> {
  const stats = await canvas.evaluate((el) => {
    const c = el as HTMLCanvasElement & { renderStats?: VisualRenderStats };
    const s = c.renderStats;
    if (!s) return null;
    return {
      drawCount: s.drawCount,
      pixelRatio: s.pixelRatio,
      restingPixelRatio: s.restingPixelRatio,
      isInteracting: s.isInteracting,
      antialias: s.antialias,
    };
  });
  if (!stats) throw new Error('Expected world-view-canvas renderStats');
  return stats;
}

async function waitForDeterministicCanvas(canvas: Locator): Promise<void> {
  await expect
    .poll(async () => {
      const s = await readRenderStats(canvas);
      return (
        s.drawCount >= 1 &&
        !s.isInteracting &&
        !s.antialias &&
        Math.abs(s.pixelRatio - 1) <= 1e-4 &&
        Math.abs(s.restingPixelRatio - 1) <= 1e-4
      );
    })
    .toBe(true);
  await canvas.evaluate(async (el) => {
    el.dispatchEvent(new Event('3da:prepare-capture'));
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    });
  });
}

async function prepareVisualScene(page: Page, scene: VisualFixtureScene): Promise<Locator> {
  await gotoApp(page, visualEntryUrl());
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  const mesh = scene.createMesh();
  await page.getByTestId('file-open-input').setInputFiles({
    name: scene.stlName,
    mimeType: 'model/stl',
    buffer: Buffer.from(toBinaryStl(mesh)),
  });
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  const canvas = page.getByTestId('world-view-canvas');
  await expect(canvas).not.toHaveAttribute('data-solid-count', '0', { timeout: 60_000 });
  await expect(canvas).toHaveAttribute('data-webgl-context', 'ready');
  if (scene.xray) {
    const xrayBtn = await selectOption(page, 'select-xray');
    await xrayBtn.click();
    await expect(xrayBtn).toHaveAttribute('aria-pressed', 'true');
    await closeSelectOptions(page);
  }
  await harness.setCamera(scene.camera);
  await expect
    .poll(async () => (await harness.readHarnessState()).camera.position.x)
    .toBeCloseTo(scene.camera.position.x, 3);
  await waitForDeterministicCanvas(canvas);
  return canvas;
}

function recordVisualArtifact(args: {
  readonly projectName: string;
  readonly scene: VisualFixtureScene;
  readonly pngBytes: Buffer;
  readonly decoded: RgbaImage;
}): VisualSceneResult {
  const { projectName, scene, pngBytes, decoded } = args;
  const sha256 = createHash('sha256').update(pngBytes).digest('hex');
  const outPng = join('visual-results', projectName, `${scene.id}.png`);
  mkdirSync(dirname(outPng), { recursive: true });
  writeFileSync(outPng, pngBytes);

  const baselinePath = join('e2e', 'visual', 'baselines', projectName, `${scene.id}.png`);
  if (env.VISUAL_UPDATE_BASELINES === '1') {
    mkdirSync(dirname(baselinePath), { recursive: true });
    writeFileSync(baselinePath, pngBytes);
  }

  let hasBaseline = false;
  let changedPixels = 0;
  let changedRatio = 0;
  let matches = true;
  let diffPath: string | null = null;
  if (existsSync(baselinePath)) {
    hasBaseline = true;
    const baselineImg = decodePng(readFileSync(baselinePath));
    const diff = diffRgbaImages(baselineImg, decoded, {
      channelTolerance: VISUAL_CHANNEL_TOLERANCE,
      maxDiffRatio: VISUAL_MAX_DIFF_RATIO,
      regions: [
        {
          id: 'top',
          label: 'Viewport',
          x: 0,
          y: 0,
          width: decoded.width,
          height: decoded.height,
        },
      ],
    });
    changedPixels = diff.changedPixels;
    changedRatio = diff.changedRatio;
    matches = diff.matches;
    if (changedPixels > 0) {
      diffPath = join('visual-results', 'diffs', `${projectName}-${scene.id}-diff.png`);
      mkdirSync(dirname(diffPath), { recursive: true });
      writeFileSync(diffPath, encodePng(diff.diffImage));
    }
  }

  const result: VisualSceneResult = {
    project: projectName,
    sceneId: scene.id,
    label: scene.label,
    width: decoded.width,
    height: decoded.height,
    sha256,
    hasBaseline,
    changedPixels,
    changedRatio,
    matches,
    diffPath,
    capturedAt: new Date().toISOString(),
  };
  const resultPath = join('visual-results', `results-${projectName}-${scene.id}.json`);
  writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`);
  return result;
}

test.describe('P2-D deterministic viewport visual snapshots (report-only)', () => {
  test.use({ actionTimeout: 20_000 });

  for (const scene of VISUAL_FIXTURE_SCENES) {
    test(`renders deterministic viewport snapshot: ${scene.id}`, async ({ page }, testInfo) => {
      const expected = testInfo.project.use.viewport ?? { width: 1280, height: 720 };
      const canvas = await prepareVisualScene(page, scene);
      const pngBytes = await canvas.screenshot({ animations: 'disabled' });
      const decoded = decodePng(pngBytes);
      expect(decoded.width).toBe(expected.width);
      expect(decoded.height).toBe(expected.height);
      expect(countNonFlatBackgroundPixels(decoded)).toBeGreaterThan(200);

      const summary = recordVisualArtifact({
        projectName: testInfo.project.name,
        scene,
        pngBytes,
        decoded,
      });
      process.stdout.write(
        `visual ${summary.project}/${summary.sceneId} sha=${summary.sha256.slice(0, 12)} diffPx=${String(summary.changedPixels)} (${(summary.changedRatio * 100).toFixed(4)}%)\n`,
      );
    });
  }
});
