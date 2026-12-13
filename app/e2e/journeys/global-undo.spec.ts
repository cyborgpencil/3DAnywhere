import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  gotoApp,
  type HarnessClient,
  type InputDriver,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function maybeShot(page: Page, name: string): Promise<void> {
  const shotDir = process.env['GLOBAL_UNDO_SHOT_DIR'];
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: path.join(shotDir, name) });
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function drawRectInSketch(
  page: Page,
  driver: InputDriver,
  p1: { readonly dx: number; readonly dy: number },
  p2: { readonly dx: number; readonly dy: number },
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap(p1);
  await driver.tap(p2);
  await page.getByTestId('tool-popup-apply').click();
  await expect(page.getByTestId('tool-popup')).toHaveCount(0);
}

async function triggerUndo(page: Page, isDesktop: boolean): Promise<void> {
  if (isDesktop) {
    await page.keyboard.press('Control+z');
  } else {
    await page.getByTestId('rail-undo').click();
  }
}

async function triggerRedo(page: Page, isDesktop: boolean): Promise<void> {
  if (isDesktop) {
    await page.keyboard.press('Control+y');
  } else {
    await page.getByTestId('rail-redo').click();
  }
}

async function pollShapeCount(harness: HarnessClient, expected: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (!model || model.status !== 'ok') return -1;
        return model.shapes.length;
      },
      { timeout: 60_000 },
    )
    .toBe(expected);
}

async function switchMode(page: Page, testId: string): Promise<void> {
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId(testId).click();
}

test.use({ actionTimeout: 15_000 });

test.describe('Global Undo & Redo across all modes and tools', () => {
  test('undoes and redoes across Sketch, Part Extrude, Parametric L-Bracket edit, and Materials', async ({
    page,
  }, testInfo) => {
    const isDesktop = testInfo.project.name === 'desktop-mouse';
    const isInner = testInfo.project.name === 'inner-screen-touch';
    test.skip(!isDesktop && !isInner, 'Desktop-mouse and inner-screen-touch only.');
    test.setTimeout(240_000);

    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    // 1. Sketch action -> switch to Part (non-undoable) -> Undo switches back to Sketch & reverses rect -> Redo restores
    await drawRectInSketch(page, driver, { dx: -70, dy: -50 }, { dx: 70, dy: 50 });
    const afterRectDoc = await harness.readDocument();
    const activeSketchId = afterRectDoc.activeSketchId;
    expect(activeSketchId).not.toBeNull();
    const activeSketchNode = activeSketchId ? afterRectDoc.nodes[activeSketchId] : undefined;
    const initialEntityCount =
      activeSketchNode?.kind === 'sketch' ? Object.keys(activeSketchNode.entities).length : 0;
    expect(initialEntityCount).toBeGreaterThan(0);

    await switchMode(page, 'mode-part');
    await expect(page.getByTestId('mode-dropdown')).toContainText('Part');

    await triggerUndo(page, isDesktop);
    await expect(page.getByTestId('mode-dropdown')).toContainText('Sketch');
    await expect
      .poll(async () => {
        const d = await harness.readDocument();
        const sk = activeSketchId ? d.nodes[activeSketchId] : undefined;
        return sk?.kind === 'sketch' ? Object.keys(sk.entities).length : -1;
      })
      .toBe(0);
    if (isDesktop) {
      await maybeShot(page, 'app-01-desktop-undo-part-to-sketch.png');
    }

    await triggerRedo(page, isDesktop);
    await expect(page.getByTestId('mode-dropdown')).toContainText('Sketch');
    await expect
      .poll(async () => {
        const d = await harness.readDocument();
        const sk = activeSketchId ? d.nodes[activeSketchId] : undefined;
        return sk?.kind === 'sketch' ? Object.keys(sk.entities).length : -1;
      })
      .toBe(initialEntityCount);

    // 2. Part Extrude -> switch to Sketch -> Undo reverses Extrude & switches to Part; 2nd Undo switches to Sketch
    await switchMode(page, 'mode-part');
    await page.getByTestId('rail-part-extrude').click();
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await pollShapeCount(harness, 1);

    await switchMode(page, 'mode-sketch');
    await expect(page.getByTestId('mode-dropdown')).toContainText('Sketch');

    await triggerUndo(page, isDesktop);
    await expect(page.getByTestId('mode-dropdown')).toContainText('Part');
    await pollShapeCount(harness, 0);
    if (isInner) {
      await maybeShot(page, 'app-03-inner-undo-sketch-to-part.png');
    }

    await triggerUndo(page, isDesktop);
    await expect(page.getByTestId('mode-dropdown')).toContainText('Sketch');
    await expect
      .poll(async () => {
        const d = await harness.readDocument();
        const sk = activeSketchId ? d.nodes[activeSketchId] : undefined;
        return sk?.kind === 'sketch' ? Object.keys(sk.entities).length : -1;
      })
      .toBe(0);

    // Redo x2 restores Sketch rect then Part Extrude
    await triggerRedo(page, isDesktop);
    await expect(page.getByTestId('mode-dropdown')).toContainText('Sketch');
    await triggerRedo(page, isDesktop);
    await expect(page.getByTestId('mode-dropdown')).toContainText('Part');
    await pollShapeCount(harness, 1);

    if (isDesktop) {
      // 3. Materials mode assign -> switch to Sketch -> Undo returns to Materials & clears style
      await switchMode(page, 'mode-materials');
      await expect(page.getByTestId('materials-panel')).toBeVisible();
      await page.getByTestId('mat-preset-pla-teal').click();
      await expect
        .poll(async () => Object.keys((await harness.readDocument()).bodyStyles ?? {}).length)
        .toBe(1);

      await switchMode(page, 'mode-sketch');
      await expect(page.getByTestId('mode-dropdown')).toContainText('Sketch');

      await triggerUndo(page, isDesktop);
      await expect(page.getByTestId('mode-dropdown')).toContainText('Mat.');
      await expect(page.getByTestId('materials-panel')).toBeVisible();
      await expect
        .poll(async () => Object.keys((await harness.readDocument()).bodyStyles ?? {}).length)
        .toBe(0);

      await triggerRedo(page, isDesktop);
      await expect
        .poll(async () => Object.keys((await harness.readDocument()).bodyStyles ?? {}).length)
        .toBe(1);
    }

    // 4. Parametric L-Bracket create + edit -> switch to Sketch -> Undo reverses edit & switches to Part -> Redo restores
    await switchMode(page, 'mode-part');
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await page.getByTestId('param-addon-def-l-bracket').click();
    await page.getByTestId('param-addon-configure').click();
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await pollShapeCount(harness, 2);

    // Edit L-Bracket Leg A from default 75 mm to 120 mm
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-edit-"]').first().click();
    await expect(page.getByTestId('param-addon-editing-badge')).toBeVisible();
    const legAInput = page.getByTestId('param-addon-field-legA');
    const origLegA = Number(await legAInput.inputValue());
    await legAInput.fill('120');
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await expect
      .poll(async () => {
        const d = await harness.readDocument();
        return Number(d.parametricObjects?.[0]?.values['legA']);
      })
      .toBe(120);

    await switchMode(page, 'mode-sketch');
    await expect(page.getByTestId('mode-dropdown')).toContainText('Sketch');

    await triggerUndo(page, isDesktop);
    await expect(page.getByTestId('mode-dropdown')).toContainText('Part');
    await expect
      .poll(async () => {
        const d = await harness.readDocument();
        return Number(d.parametricObjects?.[0]?.values['legA']);
      })
      .toBe(origLegA);
    if (isDesktop) {
      await maybeShot(page, 'app-02-desktop-undo-param-edit.png');
    }

    await triggerRedo(page, isDesktop);
    await expect(page.getByTestId('mode-dropdown')).toContainText('Part');
    await expect
      .poll(async () => {
        const d = await harness.readDocument();
        return Number(d.parametricObjects?.[0]?.values['legA']);
      })
      .toBe(120);
    if (isInner) {
      await maybeShot(page, 'app-04-inner-redo-restored.png');
    }

    expect(errors).toEqual([]);
  });
});
