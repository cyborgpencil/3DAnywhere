import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { decodePng } from '../../tools/frameCheckDiff';
import {
  createHarnessClient,
  createInputDriver,
  type HarnessClient,
  type InputDriver,
  gotoApp,
} from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

const KERNEL_WAIT_MS = 480_000;

async function setupReadySketch(
  page: Page,
  testInfo: TestInfo,
  startKernel = false,
): Promise<{ driver: InputDriver; harness: HarnessClient }> {
  test.setTimeout(600_000);
  await gotoApp(page);
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);
  await harness.waitForSolverReady();
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.deactivateTool('discard');
  if (startKernel) {
    await harness.startKernel();
  }
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
  return { driver, harness };
}

async function drawCenteredRect(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -60, dy: -40 });
  await driver.tap({ dx: 60, dy: 40 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-select').click();
  await expect(page.getByTestId('rail-tool-sketch.rect')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');
}

async function addTopEdgeDimension(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('rail-tool-dimensions.dimension').click();
  await driver.tap({ dx: 0, dy: -40 });
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-select').click();
  await expect(page.locator('[data-testid^="dim-label-"]').first()).toBeVisible();
  await expect(page.locator('[data-testid^="constraint-icon-"]').first()).toBeVisible();
}

async function countNonBackgroundPixels(page: Page): Promise<number> {
  const png = await page.getByTestId('world-view-canvas').screenshot();
  const img = decodePng(new Uint8Array(png));
  const bgR = img.data[0] ?? 0;
  const bgG = img.data[1] ?? 0;
  const bgB = img.data[2] ?? 0;
  let nonBg = 0;
  const startX = Math.floor(img.width * 0.2);
  const endX = Math.floor(img.width * 0.8);
  const startY = Math.floor(img.height * 0.2);
  const endY = Math.floor(img.height * 0.8);
  for (let y = startY; y < endY; y += 2) {
    for (let x = startX; x < endX; x += 2) {
      const i = (y * img.width + x) * 4;
      const dr = Math.abs((img.data[i] ?? 0) - bgR);
      const dg = Math.abs((img.data[i + 1] ?? 0) - bgG);
      const db = Math.abs((img.data[i + 2] ?? 0) - bgB);
      if (dr + dg + db > 18) {
        nonBg += 1;
      }
    }
  }
  return nonBg;
}

const STANDARD_VIEW_KEYS = [
  { key: 'Numpad7', view: /^Top · Ortho$/ },
  { key: 'Control+Numpad7', view: /^Bottom · Ortho$/ },
  { key: 'Numpad1', view: /^Front · Ortho$/ },
  { key: 'Control+Numpad1', view: /^Back · Ortho$/ },
  { key: 'Numpad3', view: /^Right · Ortho$/ },
  { key: 'Control+Numpad3', view: /^Left · Ortho$/ },
] as const;

test.describe('view snap visibility across Sketch and Part modes', () => {
  test('Sketch callouts, profile fills, Mode switcher, and tabs stay visible across view snaps', async ({
    page,
  }, testInfo) => {
    const { driver, harness } = await setupReadySketch(page, testInfo);
    try {
      await drawCenteredRect(page, driver);
      await addTopEdgeDimension(page, driver);

      await expect(page.locator('[data-testid^="profile-region-"]').first()).toBeVisible();
      await expect(page.locator('[data-testid^="profile-tag-"]').first()).toBeVisible();
      await expect(page.locator('[data-testid^="dim-label-"]').first()).toBeVisible();

      // Orbit off-axis in Sketch mode: off-axis closed profile fill, callouts, and UI chrome stay visible.
      await driver.viewOrbit({ dx: -140, dy: 120 }, { dx: -70, dy: -60 }, 8);
      await settledCamera(() => harness.readHarnessState());
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
      await expect(page.getByTestId('sketch-svg')).toHaveClass(/sketch-svg--hidden/);
      await expect(page.locator('[data-testid^="off-axis-profile-region-"]').first()).toBeVisible();
      await expect(page.locator('[data-testid^="profile-tag-"]').first()).toBeVisible();
      await expect(page.locator('[data-testid^="dim-label-"]').first()).toBeVisible();

      if (testInfo.project.name === 'desktop-mouse') {
        const sketchOffAxisShot = testInfo.outputPath('issue-a-sketch-off-axis.png');
        await page.screenshot({ path: sketchOffAxisShot });
        await testInfo.attach('issue-a-sketch-off-axis.png', {
          path: sketchOffAxisShot,
          contentType: 'image/png',
        });

        for (const step of STANDARD_VIEW_KEYS) {
          await page.keyboard.press(step.key);
          await settledCamera(() => harness.readHarnessState());
          await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', step.view);
          await expect(page.locator('[data-testid^="profile-tag-"]').first()).toBeVisible();
          await expect(page.locator('[data-testid^="dim-label-"]').first()).toBeVisible();
          await expect(page.getByTestId('mode-dropdown')).toBeVisible();
          await expect(page.getByTestId('bottom-tabs')).toBeVisible();
          await expect(page.getByTestId('bottom-tab-0')).toBeVisible();
        }
      } else {
        // Touch/pen smoke: snap Front via exposed cube face and verify callouts & Mode switcher stay visible.
        await expect(page.getByTestId('view-cube-face-front')).toBeVisible();
        await page.getByTestId('view-cube-face-front').click();
        await settledCamera(() => harness.readHarnessState());
        await expect(page.getByTestId('status-pill')).toHaveAttribute(
          'data-view',
          /^Front · Ortho$/,
        );
        await expect(page.locator('[data-testid^="profile-tag-"]').first()).toBeVisible();
        await expect(page.locator('[data-testid^="dim-label-"]').first()).toBeVisible();
        await expect(page.getByTestId('mode-dropdown')).toBeVisible();
      }
    } finally {
      await driver.dispose();
    }
  });

  test('Part solids stay visible after panning and snapping through standard views', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'inner-screen-pen',
      'Part standard-view visibility covered on desktop-mouse and inner-screen-touch.',
    );
    const { driver, harness } = await setupReadySketch(page, testInfo, true);
    try {
      await drawCenteredRect(page, driver);

      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
        timeout: KERNEL_WAIT_MS,
      });
      await expect(page.getByTestId('extrude-apply')).toBeEnabled();
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
        timeout: 60_000,
      });

      // Orbit and pan in Part mode, then snap to Top / Bottom / Front / Back / Right / Left.
      await driver.viewOrbit({ dx: 0, dy: 40 }, { dx: -70, dy: -60 }, 8);
      await driver.viewPan({ dx: 0, dy: 0 }, { dx: 35, dy: 20 }, 5);
      await settledCamera(() => harness.readHarnessState());

      if (testInfo.project.name === 'desktop-mouse') {
        for (const step of STANDARD_VIEW_KEYS) {
          await page.keyboard.press(step.key);
          await settledCamera(() => harness.readHarnessState());
          await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', step.view);
          await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
          await expect(page.getByTestId('world-view-canvas')).toBeVisible();
          await expect(page.getByTestId('world-view-canvas')).toHaveClass(/world-view--active/);
          await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
            'data-solid-count',
            '1',
          );
          await expect(page.getByTestId('sketch-svg')).toHaveClass(/sketch-svg--hidden/);
          expect(await countNonBackgroundPixels(page)).toBeGreaterThan(200);
          if (step.key === 'Numpad7') {
            const topShot = testInfo.outputPath('issue-a-part-top-ortho.png');
            await page.screenshot({ path: topShot });
            await testInfo.attach('issue-a-part-top-ortho.png', {
              path: topShot,
              contentType: 'image/png',
            });
          }
        }
      } else {
        await expect(page.getByTestId('view-cube-face-front')).toBeVisible();
        await page.getByTestId('view-cube-face-front').click();
        await settledCamera(() => harness.readHarnessState());
        await expect(page.getByTestId('world-view-canvas')).toBeVisible();
        await expect(page.getByTestId('world-view-canvas')).toHaveClass(/world-view--active/);
        await expect(page.getByTestId('sketch-svg')).toHaveClass(/sketch-svg--hidden/);
        expect(await countNonBackgroundPixels(page)).toBeGreaterThan(200);
      }
    } finally {
      await driver.dispose();
    }
  });
});
