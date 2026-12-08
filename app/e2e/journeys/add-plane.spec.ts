import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

test.describe('C26 Add Plane journey', () => {
  test('desktop: creates offset and angled construction planes, lists in Outliner & New Sketch picker, and creates sketch on Plane 1', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    // Open New sketch picker -> click Add plane…
    await page.getByTestId('bottom-tab-add').click();
    await expect(page.getByTestId('new-sketch-add-plane')).toBeEnabled();
    await page.getByTestId('new-sketch-add-plane').click();
    await expect(page.getByTestId('add-plane-panel')).toBeVisible();

    // Create default +20 mm offset Plane 1 from XY
    await page.getByTestId('add-plane-offset-input').fill('25');
    await page.getByTestId('add-plane-apply').click();
    await expect(page.getByTestId('add-plane-panel')).toHaveCount(0);

    // Outliner displays Plane 1 with offset badge
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    await expect(page.getByTestId('outliner-panel')).toContainText('Plane 1');
    await expect(page.getByTestId('outliner-panel')).toContainText('offset +25 mm');

    // New Sketch picker lists Plane 1 and can sketch on it
    await page.getByTestId('bottom-tab-add').click();
    const planeBtn = page.locator('[data-testid^="new-sketch-plane-node-"]', {
      hasText: 'Plane 1',
    });
    await expect(planeBtn).toBeVisible();
    await planeBtn.click();
    await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

    // Open Add plane via Command Search and create 45° angled Plane 2
    await page.keyboard.press('Control+k');
    await page.getByTestId('command-search-input').fill('Add plane');
    await page.getByTestId('command-search-item-tool.addPlane').click();
    await expect(page.getByTestId('add-plane-panel')).toBeVisible();
    await page.getByTestId('add-plane-mode-angle').click();
    await page.getByTestId('add-plane-angle-input').fill('45');
    await page.getByTestId('add-plane-apply').click();
    await expect(page.getByTestId('add-plane-panel')).toHaveCount(0);

    const doc = await harness.readDocument();
    const userPlanes = Object.values(doc.nodes).filter(
      (n) => n.kind === 'plane' && n.source.kind !== 'base',
    );
    expect(userPlanes.map((p) => p.name)).toEqual(expect.arrayContaining(['Plane 1', 'Plane 2']));
  });
});
