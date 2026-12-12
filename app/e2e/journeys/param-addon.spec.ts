import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function pollBodiesMaxZ(
  harness: HarnessClient,
  expectedCount: number,
  targetMaxZ: number,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status !== 'ok' || model.shapes.length !== expectedCount) return null;
        const maxZ = Math.max(...model.shapes.map((s) => s.boundingBoxMm.max.z));
        return Math.round(maxZ);
      },
      { timeout: 60_000 },
    )
    .toBe(targetMaxZ);
}

test.use({ actionTimeout: 15_000 });

test.describe('Parametric Objects Addon journey', () => {
  test('desktop: generates 3-body case, regenerates in place with preset, undoes cleanly, and saves custom definition', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(180_000);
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

    await page.getByTestId('param-addon-def-case-with-inserts').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('param-addon-generate')).toBeEnabled();
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);

    await pollBodiesMaxZ(harness, 3, 32);
    const afterGen = await harness.readDocument();
    expect(afterGen.parametricObjects).toHaveLength(1);
    const compAfterGen = afterGen.nodes[afterGen.activeComponentId];
    expect(compAfterGen?.kind).toBe('component');
    if (compAfterGen?.kind === 'component') {
      expect(compAfterGen.features).toHaveLength(7);
    }

    // Reopen -> In Project -> Edit -> Heavy-Wall 3x2 -> Update & Regenerate
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-edit-"]').first().click();
    await expect(page.getByTestId('param-addon-editing-badge')).toBeVisible();
    await page.getByTestId('param-addon-preset-heavy-3x2').click();
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);

    await pollBodiesMaxZ(harness, 3, 44);
    const afterRegen = await harness.readDocument();
    expect(afterRegen.parametricObjects).toHaveLength(1);
    const compAfterRegen = afterRegen.nodes[afterRegen.activeComponentId];
    if (compAfterRegen?.kind === 'component') {
      expect(compAfterRegen.features).toHaveLength(7);
    }

    // 1-step Undo rolls back the entire regeneration to base height 32 mm
    await page.keyboard.press('Control+z');
    await pollBodiesMaxZ(harness, 3, 32);

    // Save custom definition into Library
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-case-with-inserts').click();
    await page.getByTestId('param-addon-configure').click();
    await page.getByTestId('param-addon-save-def').click();
    await page.getByTestId('param-addon-save-name').fill('Custom E2E Case');
    await page.getByTestId('param-addon-save-confirm').click();
    await page.getByTestId('param-addon-back-library').click();
    await expect(page.getByTestId('param-addon-panel')).toContainText('Custom E2E Case');

    await page.screenshot({ path: testInfo.outputPath('param-addon-desktop.png') });
    await page.getByTestId('param-addon-close').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('desktop: generates the rugged box with hardware, regenerates it from parameters, and builds every feature in the real kernel', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(300_000);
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
    await page.getByTestId('param-addon-def-rugged-box').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('param-addon-panel')).toContainText('Latch & hinge gussets');
    await expect(page.getByTestId('param-addon-panel')).toContainText('Seam lip');
    await expect(page.getByTestId('param-addon-panel')).toContainText('Lid angle break');
    await expect(page.getByTestId('param-addon-panel')).toContainText('Bottom angle break');
    await expect(page.getByTestId('param-addon-panel')).toContainText('Third center hinge');
    await expect(page.getByTestId('param-addon-panel')).toContainText('Hex nuts');
    await expect(page.getByTestId('param-addon-panel')).toContainText('Threaded inserts');
    await expect(page.getByTestId('param-addon-panel')).not.toContainText('Corner gussets');
    await expect(page.getByTestId('param-addon-summary')).toContainText('6 x M3x40');
    await expect(page.getByTestId('param-addon-field-latches')).toHaveValue('2');
    await page.screenshot({ path: testInfo.outputPath('param-addon-rugged-form.png') });
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);

    // 2 shells + 2 latch arms + 6 screws + 6 hex nuts, every feature rebuilt without error
    await expect
      .poll(
        async () => {
          const model = (await harness.readHarnessState()).model;
          if (model?.status !== 'ok') return null;
          return model.error === null ? model.shapes.length : -1;
        },
        { timeout: 120_000 },
      )
      .toBe(16);
    const first = (await harness.readHarnessState()).model;
    const maxZ = Math.max(...(first?.shapes ?? []).map((s) => s.boundingBoxMm.max.z));
    expect(Math.round(maxZ)).toBe(100);
    const doc = await harness.readDocument();
    expect(doc.parametricObjects).toHaveLength(1);
    const planes = Object.values(doc.nodes).filter(
      (n) => n.kind === 'plane' && n.source.kind === 'offset',
    );
    expect(planes.length).toBeGreaterThan(5);
    expect(planes.every((n) => n.kind === 'plane' && !n.visible)).toBe(true);

    // Verify Lay flat for 3D print is ON by default in both Files menu and Settings menu
    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    await page.getByTestId('rail-settings').click();
    await expect(page.getByTestId('settings-export-lay-flat')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await page.keyboard.press('Escape');

    // Edit: switch to Chamfered + gussets (3 hinges, 7 screws, 7 nuts, 7 inserts = 25 bodies)
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-edit-"]').first().click();
    await page.getByTestId('param-addon-preset-chamfered-rugged').click();
    await expect(page.getByTestId('param-addon-field-r')).toBeDisabled();
    await expect(page.getByTestId('param-addon-field-cornerChamfer')).toBeEnabled();
    await expect(page.getByTestId('param-addon-summary')).toContainText('chamfer 12 mm');
    await page.screenshot({ path: testInfo.outputPath('param-addon-rugged-chamfered.png') });
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await expect
      .poll(
        async () => {
          const model = (await harness.readHarnessState()).model;
          if (model?.status !== 'ok') return null;
          return model.error === null ? model.shapes.length : -1;
        },
        { timeout: 120_000 },
      )
      .toBe(25);
    const chamfered = (await harness.readHarnessState()).model;
    expect(
      Math.round(Math.max(...(chamfered?.shapes ?? []).map((s) => s.boundingBoxMm.max.z))),
    ).toBe(100);
    const clipArm = chamfered?.shapes.find(
      (s) => s.boundingBoxMm.min.y < -11 && s.boundingBoxMm.max.z > 70,
    );
    expect(clipArm).toBeDefined();

    // Edit: handle on (2 x M4x55), 2 Draw latches, M4 screws, hex nuts + inserts = 23 bodies
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-edit-"]').first().click();
    await page.getByTestId('param-addon-preset-handle-box').click();
    await page.getByTestId('param-addon-field-screwD').fill('4');
    await expect(page.getByTestId('param-addon-summary')).toContainText('4 x M4x40');
    await expect(page.getByTestId('param-addon-summary')).toContainText('2 x M4x55');
    await page.screenshot({ path: testInfo.outputPath('param-addon-rugged-edit.png') });
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await expect
      .poll(
        async () => {
          const model = (await harness.readHarnessState()).model;
          if (model?.status !== 'ok') return null;
          return model.error === null ? model.shapes.length : -1;
        },
        { timeout: 120_000 },
      )
      .toBe(23);
    const drawModel = (await harness.readHarnessState()).model;
    const drawMinY = Math.min(...(drawModel?.shapes ?? []).map((s) => s.boundingBoxMm.min.y));
    const clipMinY = Math.min(...(chamfered?.shapes ?? []).map((s) => s.boundingBoxMm.min.y));
    expect(drawMinY).toBeLessThan(clipMinY);
    const after = await harness.readDocument();
    expect(after.parametricObjects).toHaveLength(1);

    // One undo returns the whole box to the 25-body version
    await page.keyboard.press('Control+z');
    await expect
      .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
        timeout: 120_000,
      })
      .toBe(25);
    expect(errors).toEqual([]);
  });
  test('inner-screen: panel stays clear of crease and keeps 44 px touch targets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const panelBox = await panel.boundingBox();
    expect(panelBox).not.toBeNull();
    if (panelBox) expect(panelBox.width).toBeLessThanOrEqual(368.5);

    const cfgBtnBox = await page.getByTestId('param-addon-configure').boundingBox();
    expect(cfgBtnBox).not.toBeNull();
    if (cfgBtnBox) expect(cfgBtnBox.height).toBeGreaterThanOrEqual(44);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    expect(overflow).toBe(false);

    await page.screenshot({ path: testInfo.outputPath('param-addon-inner.png') });
    expect(errors).toEqual([]);
  });
});
