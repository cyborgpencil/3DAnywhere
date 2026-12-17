import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.LBRACKET_SHOT_DIR ?? '';

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function expectOkShapes(harness: HarnessClient, count: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        return model?.status === 'ok' ? model.shapes.length : -1;
      },
      { timeout: 60_000 },
    )
    .toBe(count);
}

async function openLBracketConfigure(page: Page): Promise<void> {
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-more').click();
  await page.getByTestId('part-more-param-addon').click();
  await expect(page.getByTestId('param-addon-panel')).toBeVisible();
  await page.getByTestId('param-addon-card-l-bracket').click();
  await page.getByTestId('param-addon-configure').click();
  await expect(page.getByTestId('param-addon-ghost-badge')).toBeVisible();
}

async function setNumberField(page: Page, key: string, value: string): Promise<void> {
  const field = page.getByTestId(`param-addon-field-${key}`);
  await field.fill(value);
  await field.blur();
}

async function assertLeftOfFold(locator: Locator, maxRightPx = 376): Promise<void> {
  const box = await locator.boundingBox();
  expect(box).toBeTruthy();
  if (!box) return;
  expect(box.x + box.width).toBeLessThanOrEqual(maxRightPx);
}

test.use({ actionTimeout: 15_000 });

test.describe('Parametric L-Bracket Separate Leg A and Leg B settings', () => {
  test('desktop: independent Leg A / Leg B edits, labeled ghost, ? help, mm/in sync, Match Leg A, and OCCT generate', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // paramThreadsPlus default-ON since Q-269: opt out to keep the greyed-out Tapped / Threaded check
    const lBracketBase = resolveAppEntryPath();
    await gotoApp(
      page,
      `${lBracketBase}${lBracketBase.includes('?') ? '&' : '?'}flag-paramThreadsPlus=0`,
    );
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await openLBracketConfigure(page);

    // Verify separate Leg A / Leg B sections and live ghost labels
    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toContainText('Shared Bracket Dimensions');
    await expect(panel).toContainText('Leg A (X Axis)');
    await expect(panel).toContainText('Leg B (Y Axis)');
    await expect(page.getByTestId('lbracket-ghost-overlay')).toBeVisible();
    await expect(page.getByTestId('lbracket-ghost-badge-a')).toContainText(
      'Leg A · 101.6 mm · 2× Ø9.53 mm',
    );
    await expect(page.getByTestId('lbracket-ghost-badge-b')).toContainText(
      'Leg B · 101.6 mm · 2× Ø9.53 mm',
    );

    // Backspace/clear numeric inputs must allow empty in-progress editing and allow 0 & 1 holes
    const legAHolesField = page.getByTestId('param-addon-field-legAHoles');
    await legAHolesField.click();
    await legAHolesField.press('Backspace');
    await expect(legAHolesField).toHaveValue('');
    await expect(page.getByTestId('lbracket-ghost-badge-a')).toContainText('2×');
    await legAHolesField.fill('1');
    await legAHolesField.press('Enter');
    await expect(legAHolesField).toHaveValue('1');
    await expect(page.getByTestId('lbracket-ghost-badge-a')).toContainText('1× Ø9.53 mm');

    const legBHolesField = page.getByTestId('param-addon-field-legBHoles');
    await legBHolesField.click();
    await legBHolesField.press('Backspace');
    await expect(legBHolesField).toHaveValue('');
    await legBHolesField.fill('0');
    await legBHolesField.blur();
    await expect(legBHolesField).toHaveValue('0');
    await expect(page.getByTestId('lbracket-ghost-badge-b')).toContainText('0 holes');

    // Edit Leg A and Leg B independently
    await setNumberField(page, 'legA', '120');
    await setNumberField(page, 'legAHoles', '3');
    await setNumberField(page, 'legAHoleDia', '8');
    await setNumberField(page, 'legAHoleEdgeOffset', '20');
    await setNumberField(page, 'legAHoleSpacing', '32');

    await setNumberField(page, 'legB', '75');
    await setNumberField(page, 'legBHoles', '1');
    await setNumberField(page, 'legBHoleDia', '10');
    await setNumberField(page, 'legBHoleEdgeOffset', '30');

    await expect(page.getByTestId('lbracket-ghost-badge-a')).toContainText(
      'Leg A · 120 mm · 3× Ø8 mm',
    );
    await expect(page.getByTestId('lbracket-ghost-badge-b')).toContainText(
      'Leg B · 75 mm · 1× Ø10 mm',
    );
    await expect(page.getByTestId('lbracket-ghost-hole-a-2')).toBeVisible();
    await expect(page.getByTestId('lbracket-ghost-hole-b-0')).toBeVisible();
    await expect(page.getByTestId('param-addon-summary')).toContainText('120 × 75 × 50.8 mm');
    await expect(page.getByTestId('param-addon-summary')).toContainText(
      'Leg A: 3× Ø8 mm · Leg B: 1× Ø10 mm',
    );
    const canvas = page.getByTestId('world-view-canvas');
    await expect(canvas).toHaveAttribute('data-tool-preview', 'add');
    await expect
      .poll(async () => Number((await canvas.getAttribute('data-tool-preview-meshes')) ?? '0'))
      .toBeGreaterThan(0);

    await saveShot(page, 'app-01-desktop-asymmetric-ghost.png');

    // Verify ? option help and real-time right-rail mm <-> in conversion
    await page.getByTestId('param-help-legBHoleDia').click();
    await expect(page.getByTestId('opt-help-popover')).toContainText('Leg B');
    await page.getByTestId('rail-units-toggle').click();
    await expect(page.getByTestId('rail-units-toggle')).toHaveAttribute('data-unit', 'in');
    await expect(page.getByTestId('lbracket-ghost-badge-a')).toContainText('4.72 in');
    await expect(page.getByTestId('lbracket-ghost-badge-b')).toContainText('2.95 in');
    await expect(page.getByTestId('param-addon-summary')).toContainText('in');
    await expect(page.getByTestId('opt-help-popover')).toContainText('(in)');
    await saveShot(page, 'app-02-desktop-units-tooltip.png');

    // Switch back to mm and verify Match Leg A copies Leg A settings to Leg B
    await page.getByTestId('rail-units-toggle').click();
    await expect(page.getByTestId('rail-units-toggle')).toHaveAttribute('data-unit', 'mm');
    await page.getByTestId('opt-help-close').click();
    await page.getByTestId('param-addon-match-leg-a').click();
    await expect(page.getByTestId('param-addon-field-legB')).toHaveValue('120');
    await expect(page.getByTestId('param-addon-field-legBHoles')).toHaveValue('3');
    await expect(page.getByTestId('param-addon-field-legBHoleDia')).toHaveValue('8');
    await expect(page.getByTestId('lbracket-ghost-badge-b')).toContainText(
      'Leg B · 120 mm · 3× Ø8 mm',
    );

    // Verify >2 holes without 2-hole cap + overflow clear-span error + Auto-fit
    await setNumberField(page, 'legAHoles', '6');
    await setNumberField(page, 'legAHoleEdgeOffset', '20');
    await setNumberField(page, 'legAHoleSpacing', '32');
    await expect(page.getByTestId('param-addon-validation-error')).toContainText('max 3 fit');
    await page.getByTestId('param-addon-autofit-leg-a').click();
    await expect(page.getByTestId('param-addon-validation-error')).toBeHidden();
    await expect(page.getByTestId('lbracket-ghost-badge-a')).toContainText('6× Ø8 mm');

    // Verify default-OFF paramThreadsPlus greys out Tapped / Threaded with an inline note
    const typeSelect = page.getByTestId('param-addon-field-legAHoleType');
    await expect(typeSelect.locator('option[value="threaded"]')).toBeDisabled();
    await expect(page.getByTestId('param-addon-flag-note-legAHoleType')).toContainText(
      'paramThreadsPlus',
    );

    // Multi-row + Counterbore / Counterdrill + Generate real OCCT solid
    await page.getByTestId('param-addon-preset-multi-hole-cbore').click();
    await expect(page.getByTestId('param-addon-field-legAHoles')).toHaveValue('4');
    await expect(page.getByTestId('param-addon-field-legAHoleRows')).toHaveValue('2');
    await page.getByTestId('param-addon-field-legBHoleType').selectOption('counterdrill');
    await page.getByTestId('param-addon-field-legBHoleCsAnglePreset').selectOption('custom');
    await setNumberField(page, 'legBHoleCsCustomAngle', '82');
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    await expect(page.getByTestId('lbracket-ghost-overlay')).toBeHidden();
    await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
    await saveShot(page, 'app-03-desktop-generated.png');

    // Expand bottom timeline group and reopen Leg A Holes in HolePanel for Timeline editability
    const groupBtn = page.locator('[data-testid^="bottom-timeline-group-"]').first();
    await groupBtn.click();
    const legAHoleChip = page.locator(
      '[data-testid^="bottom-timeline-chip-"][data-tooltip^="Leg A Holes"]',
    );
    await expect(legAHoleChip).toBeVisible();
    await legAHoleChip.dblclick();
    await expect(page.getByTestId('hole-panel')).toBeVisible();
    await expect(page.getByTestId('hole-apply')).toBeEnabled();
    await page.getByTestId('hole-type-counterdrill').click();
    await page.getByTestId('hole-apply').click();
    await expect(page.getByTestId('hole-panel')).toBeHidden();
    await expectOkShapes(harness, 1);

    expect(errors).toEqual([]);
  });

  test('desktop (?flag-paramThreadsPlus=1): cuts helical Tapped M6 holes on L-Bracket in OCCT', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    const base = resolveAppEntryPath();
    const url = base.includes('?')
      ? `${base}&flag-paramThreadsPlus=1`
      : `${base}?flag-paramThreadsPlus=1`;
    await gotoApp(page, url);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await openLBracketConfigure(page);
    await setNumberField(page, 'legAHoles', '3');
    const typeSelect = page.getByTestId('param-addon-field-legAHoleType');
    await expect(typeSelect.locator('option[value="threaded"]')).toBeEnabled();
    await expect(page.getByTestId('param-addon-flag-note-legAHoleType')).toHaveCount(0);
    await typeSelect.selectOption('threaded');
    await page.getByTestId('param-addon-field-legAHoleThreadMetricSize').selectOption('M6');
    await page.getByTestId('param-addon-field-legBHoleType').selectOption('countersink');
    await page.getByTestId('param-addon-field-legBHoleCsAnglePreset').selectOption('100');

    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    expect(errors).toEqual([]);
  });

  test('inner-screen: crease-safe Leg A / Leg B sections, >=44px targets, Match Leg A, and labeled ghost', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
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

    await openLBracketConfigure(page);

    const panel = page.getByTestId('param-addon-panel');
    await assertLeftOfFold(panel, 376);

    const matchBtn = page.getByTestId('param-addon-match-leg-a');
    await matchBtn.scrollIntoViewIfNeeded();
    const matchBox = await matchBtn.boundingBox();
    expect(matchBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    const autoFitBtn = page.getByTestId('param-addon-autofit-leg-a');
    await autoFitBtn.scrollIntoViewIfNeeded();
    const autoFitBox = await autoFitBtn.boundingBox();
    expect(autoFitBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    const helpBtn = page.getByTestId('param-help-legA');
    await helpBtn.scrollIntoViewIfNeeded();
    const helpBox = await helpBtn.boundingBox();
    expect(helpBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(helpBox?.width ?? 0).toBeGreaterThanOrEqual(44);

    await page.getByTestId('param-addon-preset-multi-hole-cbore').scrollIntoViewIfNeeded();
    await page.getByTestId('param-addon-preset-multi-hole-cbore').click();
    await expect(page.getByTestId('lbracket-ghost-badge-a')).toContainText(
      "Leg A · 150 mm · 4×2 Ø6.4 mm C'bore",
    );
    await expect(page.getByTestId('lbracket-ghost-badge-b')).toContainText(
      "Leg B · 120 mm · 3×2 Ø6.4 mm C'sink",
    );

    const innerLegAHoles = page.getByTestId('param-addon-field-legAHoles');
    await innerLegAHoles.scrollIntoViewIfNeeded();
    await innerLegAHoles.click();
    await innerLegAHoles.press('Backspace');
    await expect(innerLegAHoles).toHaveValue('');
    await innerLegAHoles.fill('2');
    await innerLegAHoles.press('Enter');
    await expect(page.getByTestId('lbracket-ghost-badge-a')).toContainText('2×2');
    await saveShot(page, 'app-04-inner-screen.png');

    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    expect(errors).toEqual([]);
  });
});
