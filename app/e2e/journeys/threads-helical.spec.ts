import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

function threadsPlusEntryPath(): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  params.set('flag-paramThreadsPlus', '1');
  return `${pathname || '/'}?${params.toString()}`;
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function readGhostFp(page: Page): Promise<string> {
  return (await page.getByTestId('param-addon-panel').getAttribute('data-ghost-fingerprint')) ?? '';
}

async function expectGhostChange(
  page: Page,
  prevFp: string,
  act: () => Promise<void>,
): Promise<string> {
  await act();
  let nextFp = '';
  await expect
    .poll(
      async () => {
        nextFp = await readGhostFp(page);
        return nextFp;
      },
      { timeout: 10_000 },
    )
    .not.toBe(prevFp);
  expect(nextFp).not.toBe('');
  return nextFp;
}

async function readOkShapes(
  harness: HarnessClient,
): Promise<readonly { readonly faceCount: number; readonly volumeMm3: number }[] | null> {
  const model = (await harness.readHarnessState()).model;
  return model?.status === 'ok' ? model.shapes : null;
}

test.use({ actionTimeout: 15_000 });

async function openFastenerPanel(
  page: Page,
  testId: 'part-more-bolt' | 'part-more-nut',
): Promise<void> {
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-more').click();
  await page.getByTestId(testId).click();
  await expect(page.getByTestId('param-addon-panel')).toBeVisible();
}

async function exerciseFitAndClearanceControls(page: Page): Promise<void> {
  await expect(page.getByTestId('param-addon-field-fitPreset')).toBeVisible();
  await page.getByTestId('param-addon-preset-m6-hex').click();
  await page.getByTestId('param-addon-field-metricSize').selectOption('M10');
  await page.getByTestId('param-addon-field-modelThreads').check();
  await expect(page.getByTestId('param-addon-summary')).toContainText('Standard (0.20 mm/side)');
  await expect(page.getByTestId('param-addon-summary')).toContainText('50/50 split');

  let fp = await readGhostFp(page);
  fp = await expectGhostChange(page, fp, async () => {
    await page.getByTestId('param-addon-field-fitPreset').selectOption('loose');
  });
  await expect(page.getByTestId('param-addon-summary')).toContainText('Loose (0.30 mm/side)');
  await expect(page.getByTestId('param-addon-summary')).toContainText('Bolt Ø 9.5 mm/7.876 mm');

  await expectGhostChange(page, fp, async () => {
    await page.getByTestId('param-addon-field-fitMatesWithMetal').check();
  });
  await expect(page.getByTestId('param-addon-summary')).toContainText('100% printed (metal mate)');
  await expect(page.getByTestId('param-addon-summary')).toContainText('Bolt Ø 9.2 mm/7.576 mm');

  await page.getByTestId('param-addon-field-fitMatesWithMetal').uncheck();
  await page.getByTestId('param-addon-field-metricSize').selectOption('M140');
  await page.getByTestId('param-addon-field-fitPreset').selectOption('standard');
  await expect(page.getByTestId('param-addon-summary')).toContainText('consider Loose');
  await page.getByTestId('param-addon-field-fitPreset').selectOption('loose');
  await expect(page.getByTestId('param-addon-summary')).not.toContainText('consider Loose');

  await page.getByTestId('param-addon-back-library').click();
  await page.getByTestId('param-addon-def-nut').click();
  await page.getByTestId('param-addon-configure').click();
  await expect(page.getByTestId('param-addon-field-nutClearanceMm')).toHaveCount(0);
  await expect(page.getByTestId('param-addon-field-fitPreset')).toBeVisible();
  await page.getByTestId('param-addon-back-library').click();
  await page.getByTestId('param-addon-def-bolt').click();
  await page.getByTestId('param-addon-configure').click();
}

async function exerciseRodAndLeadNutControls(page: Page): Promise<void> {
  await expect(page.getByTestId('param-addon-field-partMode')).toBeVisible();
  let fp = await readGhostFp(page);

  fp = await expectGhostChange(page, fp, async () => {
    await page.getByTestId('param-addon-preset-m140x6-rod-245').click();
  });
  await expect(page.getByTestId('param-addon-summary')).toContainText('Length 245 mm');

  await expectGhostChange(page, fp, async () => {
    await page.getByTestId('param-addon-preset-tr8x8-rod-flange-nut').click();
  });
  await expect(page.getByTestId('param-addon-summary')).toContainText(
    '2 bodies (Threaded Rod + Flanged Lead Nut)',
  );

  await page.getByTestId('param-addon-back-library').click();
  await page.getByTestId('param-addon-def-nut').click();
  await page.getByTestId('param-addon-configure').click();
  fp = await readGhostFp(page);

  fp = await expectGhostChange(page, fp, async () => {
    await page.getByTestId('param-addon-preset-m140x6-hex-nut').click();
  });
  await expect(page.getByTestId('param-addon-summary')).toContainText('AF 210 mm · Height 112 mm');

  await expectGhostChange(page, fp, async () => {
    await page.getByTestId('param-addon-preset-tr8x8-nut').click();
  });
  await expect(page.getByTestId('param-addon-summary')).toContainText('Height 14 mm');

  await page.getByTestId('param-addon-back-library').click();
  await page.getByTestId('param-addon-def-bolt').click();
  await page.getByTestId('param-addon-configure').click();
}

async function exerciseExtendedPresetsAndGhost(page: Page): Promise<void> {
  await expect(page.getByTestId('param-addon-preset-tr8x8-leadscrew')).toBeVisible();
  await expect(page.getByTestId('param-addon-preset-acme-12-10')).toBeVisible();
  await expect(page.getByTestId('param-addon-preset-m140x6-heavy')).toBeVisible();

  const panel = page.getByTestId('param-addon-panel');
  await expect(panel).toHaveAttribute('data-ghost-add-tris', /[1-9]\d*/);
  let fp = await readGhostFp(page);

  fp = await expectGhostChange(page, fp, async () => {
    await page.getByTestId('param-addon-preset-m140x6-heavy').click();
  });
  await expect(page.getByTestId('param-addon-summary')).toContainText('M140');
  await expect(page.getByTestId('param-addon-summary')).toContainText('6 mm');

  fp = await expectGhostChange(page, fp, async () => {
    await page.getByTestId('param-addon-preset-tr8x8-leadscrew').click();
  });
  await expect(page.getByTestId('param-addon-summary')).toContainText('Tr8x8');
  await expect(page.getByTestId('param-addon-summary')).toContainText('4-start');
  fp = await expectGhostChange(page, fp, async () => {
    await page.getByTestId('param-addon-field-threadHand').selectOption('left');
  });

  fp = await expectGhostChange(page, fp, async () => {
    await page.getByTestId('param-addon-preset-acme-12-10').click();
  });
  await expect(page.getByTestId('param-addon-summary')).toContainText('ACME');

  await expectGhostChange(page, fp, async () => {
    await page.getByTestId('param-addon-preset-custom-lh-30').click();
  });
  await expect(page.getByTestId('param-addon-summary')).toContainText('Custom');
}

test.describe('Helical threads & profiles (ISO, Unified, Tr, ACME, Custom)', () => {
  test('desktop: gates new profiles behind paramThreadsPlus, updates live helical ghost across profiles, and generates real OCCT helical solid', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    await openFastenerPanel(page, 'part-more-bolt');
    const stdOptsDefault = await page
      .getByTestId('param-addon-field-system')
      .locator('option')
      .evaluateAll((els) => els.map((o) => (o as HTMLOptionElement).value));
    expect(stdOptsDefault).toEqual(['metric', 'sae']);
    await expect(page.getByTestId('param-addon-field-trSize')).toHaveCount(0);
    await expect(page.getByTestId('param-addon-field-fitPreset')).toHaveCount(0);
    await expect(page.getByTestId('param-addon-field-partMode')).toHaveCount(0);
    await expect(page.getByTestId('param-addon-preset-tr8x8-leadscrew')).toHaveCount(0);
    await page.getByTestId('param-addon-back-library').click();
    await page.getByTestId('param-addon-def-nut').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('param-addon-field-nutClearanceMm')).toBeVisible();
    const nutOptsDefault = await page
      .getByTestId('param-addon-field-nutStyle')
      .locator('option')
      .evaluateAll((els) => els.map((o) => (o as HTMLOptionElement).value));
    expect(nutOptsDefault).not.toContain('leadscrew-flange');

    await gotoApp(page, threadsPlusEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await openFastenerPanel(page, 'part-more-bolt');
    await exerciseExtendedPresetsAndGhost(page);
    await exerciseFitAndClearanceControls(page);
    await exerciseRodAndLeadNutControls(page);

    await page.getByTestId('param-addon-preset-m6-hex').click();
    await page.getByTestId('param-addon-field-metricSize').selectOption('M10');
    await page.getByTestId('param-addon-field-metricLength').selectOption('16');
    await page.getByTestId('param-addon-field-modelThreads').check();
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);

    await expect
      .poll(async () => (await readOkShapes(harness))?.length ?? -1, { timeout: 90_000 })
      .toBe(1);
    const boltShapes = await readOkShapes(harness);
    expect(boltShapes?.[0]?.faceCount ?? 0).toBeGreaterThan(12);
    expect(boltShapes?.[0]?.volumeMm3 ?? 0).toBeGreaterThan(1000);

    expect(errors).toEqual([]);
  });

  test('inner-screen: keeps thread profile configure panel crease-safe <= 376 px with >= 44 px targets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page, threadsPlusEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-bolt').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    await page.getByTestId('param-addon-preset-acme-12-10').click();
    await expect(panel).toHaveAttribute('data-ghost-add-tris', /[1-9]\d*/);
    await expect(page.getByTestId('param-addon-field-fitPreset')).toBeVisible();
    await page.getByTestId('param-addon-field-fitPreset').selectOption('loose');
    await expect(page.getByTestId('param-addon-summary')).toContainText('Loose (0.30 mm/side)');
    await page.getByTestId('param-addon-preset-m140x6-rod-245').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Length 245 mm');

    const panelBox = await panel.boundingBox();
    expect(panelBox).not.toBeNull();
    if (panelBox) expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(376);

    const genBtn = page.getByTestId('param-addon-generate');
    const genBox = await genBtn.boundingBox();
    expect(genBox).not.toBeNull();
    if (genBox) expect(genBox.height).toBeGreaterThanOrEqual(44);

    expect(errors).toEqual([]);
  });
});
