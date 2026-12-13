import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

test.describe('Part mode Hole tool reference option', () => {
  test('picks an edge reference, sets an offset, updates hole position live, and supports Outliner pick', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered on desktop and inner-screen.');
    test.setTimeout(180_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    // Seed a 40x30x10 solid body.
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -80, dy: 60 });
    await driver.tap({ dx: 80, dy: -60 });
    await page.getByTestId('tool-popup-apply').click();

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
      timeout: KERNEL_WAIT_MS,
    });
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
      timeout: 60_000,
    });

    // Open Hole and place Point 1 near top face center.
    await page.getByTestId('rail-part-hole').click();
    await expect(page.getByTestId('hole-panel')).toBeVisible();
    await expect(page.getByTestId('rail-slider-label')).toHaveText('DIA');

    const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
    if (!canvasBox) throw new Error('world-view-canvas missing boundingBox');
    const cx = canvasBox.x + canvasBox.width / 2;
    const cy = canvasBox.y + canvasBox.height / 2 - 25;

    await page.mouse.click(cx, cy);
    await expect(page.getByTestId('hole-point-chip-0')).toBeVisible();

    // Enter reference pick mode and pick an edge on the top face by stepping along +Y on screen.
    await page.getByTestId('hole-pick-ref').click();
    await expect(page.getByTestId('hole-pick-ref')).toHaveAttribute('aria-pressed', 'true');

    let pickedEdge = false;
    for (let dy = 12; dy <= 140; dy += 8) {
      await page.mouse.click(cx + 28, cy + dy);
      const chipVisible = await page
        .getByTestId('hole-ref-chip')
        .isVisible()
        .catch(() => false);
      if (chipVisible) {
        const text = (await page.getByTestId('hole-ref-chip').textContent()) ?? '';
        if (/edge/i.test(text)) {
          expect(text).not.toMatch(/\d{5,}/);
          pickedEdge = true;
          break;
        }
        // Re-arm pick if a vertex or body was hit first.
        await page.getByTestId('hole-pick-ref').click();
      }
    }
    expect(pickedEdge).toBe(true);
    await expect(page.getByTestId('hole-ref-highlight')).toBeVisible();
    await expect(page.getByTestId('rail-slider-label')).toHaveText('OFFS');

    // Type a new Offset (8 mm) and verify the overlay badge and hole position update live.
    if (testInfo.project.name === 'desktop-mouse') {
      await page.getByTestId('hole-ref-offset').click();
      await expect(page.getByTestId('hole-ref-offset-input')).toBeFocused();
      await page.keyboard.type('8');
      await page.keyboard.press('Tab');
    } else {
      await page.getByTestId('hole-ref-offset').tap();
      await page.getByTestId('numpad-key-8').tap();
      await page.getByTestId('numpad-done').tap();
    }
    await expect(page.getByTestId('hole-ref-offset')).toContainText('8.00 mm');
    await expect(page.getByTestId('hole-ref-offset-badge')).toContainText('8.00 mm');

    // Also verify picking any item from the Outliner sets it as Reference with Offset X/Y.
    if (testInfo.project.name === 'desktop-mouse') {
      await page.getByTestId('hole-pick-ref').click();
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      await page
        .locator('[data-testid^="outliner-name-"]')
        .filter({ hasText: 'Sketch 1' })
        .first()
        .click();
      await expect(page.getByTestId('hole-ref-chip')).toContainText('Sketch 1');
      await expect(page.getByTestId('hole-ref-offset-y')).toBeVisible();
      await page.getByTestId('hole-ref-offset').click();
      await expect(page.getByTestId('hole-ref-offset-input')).toBeFocused();
      await page.keyboard.type('10');
      await page.keyboard.press('Tab');
      await expect(page.getByTestId('hole-pt-x')).toContainText('10.00 mm');
    }

    // Apply Hole and verify commit.
    await page.getByTestId('hole-apply').click();
    await expect(page.getByTestId('hole-panel')).toHaveCount(0, { timeout: 60_000 });
    const doc = await harness.readDocument();
    const comp = doc.nodes[doc.activeComponentId];
    expect(comp?.kind).toBe('component');
    if (comp?.kind === 'component') {
      const hole = comp.features.find((f) => f.kind === 'hole');
      expect(hole?.kind).toBe('hole');
      if (hole?.kind === 'hole' && testInfo.project.name === 'desktop-mouse') {
        expect(hole.pointsMm[0]?.x).toBeCloseTo(10, 2);
      }
    }
  });
});
