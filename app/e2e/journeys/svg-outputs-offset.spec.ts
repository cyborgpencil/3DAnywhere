import { expect, test } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';

function assertClosedAddedLoops(
  entities: Record<
    string,
    { readonly kind: string; readonly startPointId?: string; readonly endPointId?: string }
  >,
  baselineEntityIds: ReadonlySet<string>,
): void {
  const addedLines = Object.entries(entities)
    .filter(([id, ent]) => ent.kind === 'line' && !baselineEntityIds.has(id))
    .map(([, ent]) => ent);
  expect(addedLines.length).toBeGreaterThan(4);
  const deg = new Map<string, number>();
  for (const line of addedLines) {
    if (!line.startPointId || !line.endPointId) continue;
    deg.set(line.startPointId, (deg.get(line.startPointId) ?? 0) + 1);
    deg.set(line.endPointId, (deg.get(line.endPointId) ?? 0) + 1);
  }
  expect(deg.size).toBe(addedLines.length);
  expect([...deg.values()].every((count) => count === 2)).toBe(true);
}

test.describe('SVG outputs step 5: Offset tool', () => {
  test('opens Modify > Offset first in flyout, previews Outside/Inside offsets, applies closed loops, undoes in one step, and discards on Esc', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(120_000);

    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      // Draw an 80 x 50 mm rectangle centered at origin (x: -40..40, y: -25..25 mm).
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -160, dy: 100 });
      await driver.tap({ dx: 160, dy: -100 });
      await page.getByTestId('tool-popup-apply').click();

      // Draw a Ø 20 mm circle centered at origin (center 0,0, rim 10,0 mm = dx 40).
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 40, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      await page.keyboard.press('Escape');

      const docBefore = await harness.readDocument();
      const sketchBefore = docBefore.nodes[docBefore.activeSketchId ?? ''];
      if (sketchBefore?.kind !== 'sketch') throw new Error('Expected active sketch');
      const baselineEntityIds = new Set(Object.keys(sketchBefore.entities));

      // Open Modify flyout in Sketch mode: CAD Offset, Trim, and Mirror stay in Sketch Mode.
      await page.getByTestId('rail-modify').click();
      await expect(page.getByTestId('modify-flyout')).toBeVisible();
      const menuItems = page.getByTestId('modify-flyout').getByRole('menuitem');
      await expect(menuItems).toHaveCount(3);
      await expect(menuItems.nth(0)).toHaveText('Offset');
      await page.getByTestId('modify-offset').click();

      await expect(page.getByTestId('offset-panel')).toBeVisible();
      await expect(page.getByTestId('status-pill')).toContainText(
        'Offset · click closed regions · Enter applies',
      );
      await expect(page.getByTestId('offset-subtitle')).toHaveText('0 regions');
      await expect(page.getByTestId('offset-apply')).toBeDisabled();

      // Pick the holed region between rectangle and circle (x = 25, y = 0 mm -> dx 100, dy 0).
      await driver.hover({ dx: 100, dy: 0 });
      await expect(
        page.locator('[data-testid^="offset-region-"][data-hovered="true"]'),
      ).toHaveCount(1);
      await driver.tap({ dx: 100, dy: 0 });

      await expect(page.getByTestId('offset-subtitle')).toHaveText('1 region · Cut');
      await expect(page.getByTestId('offset-preview')).toBeAttached();
      await expect(page.getByTestId('offset-preview')).toHaveAttribute('data-loop-count', '2');
      await expect(page.getByTestId('offset-apply')).toBeEnabled();

      // Set Distance to 3 mm and take desktop screenshot.
      await page.getByTestId('offset-distance-field').click();
      await page.keyboard.type('3');
      await expect(page.getByTestId('offset-distance-field').locator('input')).toHaveValue('3');
      await expect(page.getByTestId('offset-preview')).toBeAttached();

      const shot = testInfo.outputPath('svg-out-11-built.png');
      await page.screenshot({ path: shot });
      await testInfo.attach('svg-out-11-built.png', { path: shot, contentType: 'image/png' });

      // Press Enter to apply and close.
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('offset-panel')).toBeHidden();

      const docAfterOutside = await harness.readDocument();
      const sketchAfterOutside = docAfterOutside.nodes[docAfterOutside.activeSketchId ?? ''];
      if (sketchAfterOutside?.kind !== 'sketch') throw new Error('Expected active sketch');
      assertClosedAddedLoops(sketchAfterOutside.entities, baselineEntityIds);

      // One Ctrl+Z removes all added offset entities.
      await page.keyboard.press('Control+z');
      await expect
        .poll(async () => {
          const d = await harness.readDocument();
          const sk = d.nodes[d.activeSketchId ?? ''];
          return sk?.kind === 'sketch' ? Object.keys(sk.entities).length : -1;
        })
        .toBe(baselineEntityIds.size);

      // Repeat with Side Inside and apply via Enter, then undo.
      await page.getByTestId('rail-modify').click();
      await page.getByTestId('modify-offset').click();
      await expect(page.getByTestId('offset-panel')).toBeVisible();
      await driver.tap({ dx: 100, dy: 0 });
      await page.getByTestId('offset-side-inside').click();
      await expect(page.getByTestId('offset-preview')).toHaveAttribute('data-loop-count', '2');
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('offset-panel')).toBeHidden();

      const docAfterInside = await harness.readDocument();
      const sketchAfterInside = docAfterInside.nodes[docAfterInside.activeSketchId ?? ''];
      if (sketchAfterInside?.kind !== 'sketch') throw new Error('Expected active sketch');
      assertClosedAddedLoops(sketchAfterInside.entities, baselineEntityIds);

      await page.keyboard.press('Control+z');
      await expect
        .poll(async () => {
          const d = await harness.readDocument();
          const sk = d.nodes[d.activeSketchId ?? ''];
          return sk?.kind === 'sketch' ? Object.keys(sk.entities).length : -1;
        })
        .toBe(baselineEntityIds.size);

      // Reopen via Modify, pick region, press Esc and assert discard.
      await page.getByTestId('rail-modify').click();
      await page.getByTestId('modify-offset').click();
      await expect(page.getByTestId('offset-panel')).toBeVisible();
      await driver.tap({ dx: 100, dy: 0 });
      await expect(page.getByTestId('offset-preview')).toBeAttached();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('offset-panel')).toBeHidden();

      const docAfterEsc = await harness.readDocument();
      const sketchAfterEsc = docAfterEsc.nodes[docAfterEsc.activeSketchId ?? ''];
      if (sketchAfterEsc?.kind !== 'sketch') throw new Error('Expected active sketch');
      expect(Object.keys(sketchAfterEsc.entities).length).toBe(baselineEntityIds.size);
    } finally {
      await driver.dispose();
    }
  });
});
