import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp, resolveAppEntryPath } from '../drivers';

const EXPECTED_SESSIONS = [
  'align-session',
  'array-session',
  'boolean-session',
  'bridge-session',
  'cam-session',
  'combine-regions-session',
  'construct-session',
  'extrude-session',
  'fillet-session',
  'hatch-session',
  'hole-session',
  'materials-session',
  'mesh-mode-session',
  'motion-mode-session',
  'move-session',
  'offset-session',
  'param-addon-session',
  'pattern-session',
  'project-images-session',
  'project-session',
  'revolve-session',
  'scan-mode-session',
  'send-sketch-session',
  'sketch-align-session',
  'sketch3d-session',
  'solid-tools-session',
  'split-session',
  'stroke-outline-session',
  'svg-mode-session',
  'text-emboss-session',
  'trace-session',
] as const;

const EXPECTED_LAZY_SESSIONS = [
  'align-session',
  'cam-session',
  'combine-regions-session',
  'hatch-session',
  'materials-session',
  'mesh-mode-session',
  'motion-mode-session',
  'move-session',
  'offset-session',
  'param-addon-session',
  'project-images-session',
  'project-session',
  'scan-mode-session',
  'send-sketch-session',
  'sketch-align-session',
  'sketch3d-session',
  'stroke-outline-session',
  'svg-mode-session',
  'text-emboss-session',
  'trace-session',
] as const;

function urlWithFeatureHostFlag(enabled: boolean): string {
  const url = new URL(resolveAppEntryPath(), 'http://localhost');
  url.searchParams.set('3da-test', '1');
  url.searchParams.set('flag-featureHostApi', enabled ? '1' : '0');
  return `${url.pathname}${url.search}`;
}

test.describe('P3-B Feature Host API', () => {
  test('registers feature-owned sessions and lazily mounts mode hosts by default with opt-out', async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const harness = createHarnessClient(page);

    // 1. Explicit opt-out load (?flag-featureHostApi=0): registry reports enabled=false & all 31 registered.
    await gotoApp(page, urlWithFeatureHostFlag(false));
    const optOutStats = await harness.readFeatureHostState();
    expect(optOutStats.enabled).toBe(false);
    for (const id of EXPECTED_SESSIONS) {
      expect(optOutStats.registeredSessions).toContain(id);
    }
    for (const id of EXPECTED_LAZY_SESSIONS) {
      expect(optOutStats.lazySessions).toContain(id);
    }

    // 2. Default load (flag ON): verify Extrude, Solid Tools, lazy Parametric objects, Materials, and CAM run cleanly via FeatureHostContext.
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const enabledStats = await harness.readFeatureHostState();
    expect(enabledStats.enabled).toBe(true);
    for (const id of EXPECTED_SESSIONS) {
      expect(enabledStats.registeredSessions).toContain(id);
    }
    for (const id of EXPECTED_LAZY_SESSIONS) {
      expect(enabledStats.lazySessions).toContain(id);
    }
    expect(enabledStats.activeSessions).not.toContain('materials-session');
    expect(enabledStats.activeSessions).not.toContain('cam-session');

    // Draw a rectangle and open Part > Extrude through the feature-owned Extrude session.
    await page.getByTestId('rail-tool-sketch.rect').click();
    await expect(page.getByTestId('tool-popup')).toBeVisible();
    await driver.tap({ dx: -60, dy: -45 });
    await driver.tap({ dx: 60, dy: 45 });
    await page.getByTestId('tool-popup-apply').click();
    await expect(page.getByTestId('tool-popup')).toHaveCount(0);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-panel')).toBeVisible();

    await expect
      .poll(async () => (await harness.readFeatureHostState()).activeSessions)
      .toContain('extrude-session');

    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
      timeout: 480_000,
    });
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

    await expect
      .poll(async () => {
        const model = (await harness.readHarnessState()).model;
        return model?.status === 'ok' ? model.shapes.length : 0;
      })
      .toBe(1);

    // Enter Part More > Draft and verify solid-tools-session activates, then cancel with Escape.
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-draft').click();
    await expect
      .poll(async () => (await harness.readFeatureHostState()).activeSessions)
      .toContain('solid-tools-session');
    await page.keyboard.press('Escape');
    await expect
      .poll(async () => (await harness.readFeatureHostState()).activeSessions)
      .not.toContain('solid-tools-session');

    // Open Part More > Parametric objects and verify param-addon-session activates, then close with Escape.
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect
      .poll(async () => (await harness.readFeatureHostState()).activeSessions)
      .toContain('param-addon-session');
    await page.keyboard.press('Escape');
    await expect
      .poll(async () => (await harness.readFeatureHostState()).activeSessions)
      .not.toContain('param-addon-session');

    // Enter Materials mode: lazily mounts MaterialsSessionHost and marks materials-session active.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-materials').click();
    await expect(page.getByTestId('materials-panel')).toBeVisible();

    await expect
      .poll(async () => (await harness.readFeatureHostState()).activeSessions)
      .toContain('materials-session');

    await page.getByTestId('mat-preset-pla-teal').click();
    await expect
      .poll(async () => Object.keys((await harness.readDocument()).bodyStyles ?? {}).length)
      .toBe(1);

    // Enter CAM mode: lazily mounts CAM session and marks cam-session active.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-cam').click();
    await expect
      .poll(async () => (await harness.readFeatureHostState()).activeSessions)
      .toContain('cam-session');

    expect(errors).toEqual([]);
  });
});
