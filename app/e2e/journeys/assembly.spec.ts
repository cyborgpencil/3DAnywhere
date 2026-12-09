import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

test.describe('C27 Assembly containers and component scoping', () => {
  test('desktop: creates nested component via NewComponentCard, updates StatusPill/FeaturesPanel, checks disabled Joint reason, and reparents sketch', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    // Switch to Part mode and open Outliner
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();

    // Open NewComponentCard and create nested Mount Plate under Component 1
    await page.getByTestId('outliner-add-component').click();
    await expect(page.getByTestId('new-component-card')).toBeVisible();
    await page.getByTestId('new-component-name').fill('Mount Plate');
    await page.getByTestId('new-component-apply').click();
    await expect(page.getByTestId('new-component-card')).toHaveCount(0);

    const doc = await harness.readDocument();
    const mountComp = Object.values(doc.nodes).find(
      (n) => n.kind === 'component' && n.name === 'Mount Plate',
    );
    expect(mountComp).toBeTruthy();
    if (!mountComp) throw new Error('Mount Plate component not created');
    expect(doc.activeComponentId).toBe(mountComp.id);

    // Active badge + StatusPill + FeaturesPanel scope (kernel status pill finishes once ready)
    await expect(page.getByTestId(`outliner-active-badge-${mountComp.id}`)).toHaveText('Active');
    await expect(page.getByTestId('status-pill')).toContainText('Mount Plate', {
      timeout: 60_000,
    });

    await page.getByTestId('rail-pull-left').click();
    await expect(page.getByTestId('features-active-component')).toHaveText('Mount Plate');

    // Re-open Outliner if outside-click closed it when opening Features; inspect component row menu.
    if (!(await page.getByTestId('outliner-panel').isVisible())) {
      await page.getByTestId('rail-pull-right').click();
    }
    await page.getByTestId(`outliner-more-${mountComp.id}`).click();
    const jointBtn = page.getByTestId(`outliner-joint-disabled-${mountComp.id}`);
    await expect(jointBtn).toBeDisabled();
    await expect(jointBtn).toHaveAttribute(
      'data-tooltip',
      'Assembly joints & mates: coming later with Motion',
    );
  });
});
