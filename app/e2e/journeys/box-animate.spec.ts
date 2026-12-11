import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function saveShot(page: Page, name: string): Promise<void> {
  const dir = process.env.BOX_ANIMATE_SHOT_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, name) });
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function scrubTo(scrubInput: Locator, timeSec: number): Promise<void> {
  await scrubInput.fill(String(timeSec));
}

test.use({ actionTimeout: 20_000 });

test.describe('Rugged Box Animate & Upgraded Motion Tool (motion-07, param-addon-15..16)', () => {
  test('desktop: generates Rugged Storage Box, animates latches and lid via Animate preview without changing geometry, and promotes to Motion Mode', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(360_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();

    await page.getByTestId('param-addon-def-rugged-box').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('param-addon-animate')).toBeVisible();
    await expect(page.getByTestId('param-addon-animate')).toBeEnabled();

    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);

    await expect
      .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
        timeout: 120_000,
      })
      .toBeGreaterThanOrEqual(8);

    const beforeDoc = await harness.readDocument();
    const beforeShapeCount = Object.keys(beforeDoc.nodes).length;
    expect(beforeDoc.motion).toBeUndefined();

    // Open Parametric Objects -> In Project -> Animate without altering saved geometry
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    const instAnimate = page.locator('[data-testid^="param-addon-instance-animate-"]').first();
    await expect(instAnimate).toBeVisible();
    await instAnimate.click();

    await expect(page.getByTestId('box-animate-preview-bar')).toBeVisible();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await expect(page.getByTestId('box-animate-preview-badge')).toContainText(
      'preview only · geometry unchanged',
    );
    const fitBtn = page.getByRole('button', { name: /Fit/i }).first();
    if (await fitBtn.isVisible()) await fitBtn.click();
    await saveShot(page, 'app-01-box-animate-preview.png');

    // Scrub to 1.0 s (latches unlatched) and 2.2 s (lid opened 105 deg)
    const scrub = page.getByTestId('box-animate-scrub');
    await scrubTo(scrub, 1.0);
    await expect(page.getByTestId('box-animate-stage')).toContainText('Lid opening');
    await scrubTo(scrub, 2.2);
    await expect(page.getByTestId('box-animate-time')).toContainText('0:02.2 / 0:05.0');
    await saveShot(page, 'app-02-box-animate-open.png');

    // Reset & step controls work cleanly and leave saved document geometry / motion unchanged
    await page.getByTestId('box-animate-reset').click();
    await expect(page.getByTestId('box-animate-time')).toContainText('0:00.0 / 0:05.0');
    await page.getByTestId('box-animate-step-fwd').click();
    await expect(page.getByTestId('box-animate-time')).toContainText('0:00.1 / 0:05.0');

    const duringPreviewDoc = await harness.readDocument();
    expect(Object.keys(duringPreviewDoc.nodes).length).toBe(beforeShapeCount);
    expect(duringPreviewDoc.motion).toBeUndefined();

    // Promote preview into Motion Mode via Edit in Motion
    await page.getByTestId('box-animate-edit-motion').click();

    await expect(page.getByTestId('motion-transport')).toBeVisible();
    await expect(page.getByTestId('motion-reset')).toBeVisible();
    await expect(page.getByTestId('motion-step-back')).toBeVisible();
    await expect(page.getByTestId('motion-step-fwd')).toBeVisible();

    const afterMotionDoc = await harness.readDocument();
    expect(afterMotionDoc.motion?.joints.length ?? 0).toBeGreaterThanOrEqual(3);
    expect(afterMotionDoc.motion?.joints.map((j) => j.name)).toEqual(
      expect.arrayContaining(['Lid Rear Hinge', 'Latch Arm 1 Pivot']),
    );

    // Verify upgraded Joint tool presets & anchor helpers in Motion Mode
    await page.getByTestId('rail-motion-joint').click();
    await expect(page.getByTestId('motion-joint-panel')).toBeVisible();
    await page.getByTestId('motion-preset-hinge').click();
    await expect(page.getByTestId('motion-min')).toHaveValue('-105');
    await expect(page.getByTestId('motion-auto-keys')).toBeChecked();
    await expect(page.getByTestId('motion-anchor-rear-hinge')).toBeVisible();
    await expect(page.getByTestId('motion-anchor-front-pivot')).toBeVisible();
    await saveShot(page, 'app-03-motion-upgrade.png');

    expect(errors).toEqual([]);
  });

  test('inner-screen: Animate option and floating preview bar maintain 44 px touch targets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(360_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-rugged-box').click();
    await page.getByTestId('param-addon-configure').click();
    await page.getByTestId('param-addon-generate').click();

    await expect
      .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
        timeout: 120_000,
      })
      .toBeGreaterThanOrEqual(8);

    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-animate-"]').first().click();

    await expect(page.getByTestId('box-animate-preview-bar')).toBeVisible();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    const fitBtn = page.getByRole('button', { name: /Fit/i }).first();
    if (await fitBtn.isVisible()) await fitBtn.click();
    await scrubTo(page.getByTestId('box-animate-scrub'), 2.2);
    await saveShot(page, 'app-04-inner-box-animate.png');

    for (const id of [
      'box-animate-reset',
      'box-animate-play',
      'box-animate-edit-motion',
      'box-animate-close',
    ]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box).not.toBeNull();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    }

    await page.getByTestId('box-animate-close').click();
    await expect(page.getByTestId('box-animate-preview-bar')).toHaveCount(0);
  });
});
