import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

async function openSelectPopup(page: Page, isDesktop: boolean): Promise<void> {
  const selectBtn = page.getByTestId('rail-select');
  const box = await selectBtn.boundingBox();
  if (!box) throw new Error('rail-select box missing');
  if (isDesktop) {
    await selectBtn.click({ button: 'right' });
  } else {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(520);
    await page.mouse.up();
  }
  await expect(page.getByTestId('select-tool-popup')).toBeVisible();
}

test.describe('Select tools pop-up, paint select, modifiers, and Sketch select linked (B3)', () => {
  test('opens Select pop-up on hold/right-click, sweeps Paint, and double-taps Sketch chain', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered on desktop and inner-screen.');
    test.setTimeout(180_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    // Draw a closed 4-edge rectangle in clear canvas space above origin on both layouts.
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: 20, dy: -140 });
    await driver.tap({ dx: 180, dy: -20 });
    await page.getByTestId('tool-popup-apply').click();
    await page.getByTestId('rail-select').click();

    const isDesktop = testInfo.project.name === 'desktop-mouse';
    await openSelectPopup(page, isDesktop);
    await page.getByTestId('select-tool-paint').click();
    await expect(page.getByTestId('select-tool-popup')).toHaveCount(0);
    await expect(page.getByTestId('rail-select')).toContainText('Paint');
    await expect(page.getByTestId('rail-slider-right')).toHaveAttribute(
      'data-slider-param',
      'paint-radius',
    );
    await expect(page.getByTestId('rail-slider-label')).toHaveText('RAD');

    // Paint select brush across the top edge (away from H badge at dx=100) selects entities.
    await driver.drag({ dx: 45, dy: -165 }, { dx: 65, dy: -115 });
    await expect(page.getByTestId('status-pill')).toContainText('selected');

    // Short tap keeps Paint tool active.
    await page.getByTestId('rail-select').click();
    await expect(page.getByTestId('rail-select')).toContainText('Paint');

    // Switch back to Click via Select pop-up, clear on empty canvas, and double-tap/click top edge -> selects whole 4-edge loop.
    await openSelectPopup(page, isDesktop);
    await page.getByTestId('select-tool-click').click();
    await driver.tap({ dx: 100, dy: -200 });
    await driver.tap({ dx: 55, dy: -140 });
    await driver.tap({ dx: 55, dy: -140 });
    await expect(page.getByTestId('status-pill')).toContainText('4 selected');
  });
});
