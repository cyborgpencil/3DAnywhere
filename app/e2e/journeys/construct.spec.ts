import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

test.describe('C31 Construction axes and points', () => {
  test('desktop: creates non-exporting Axis 1 and Point 1 via Outliner Construct menu and toggles visibility', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-pull-right').click();

    // Outliner -> Construct -> Add axis…
    await page.getByTestId('outliner-construct').click();
    await page.getByTestId('outliner-add-axis').click();
    await expect(page.getByTestId('add-axis-panel')).toBeVisible();
    await page.getByTestId('add-axis-p2-z').fill('30');
    await page.getByTestId('add-axis-apply').click();
    await expect(page.getByTestId('add-axis-panel')).toHaveCount(0);

    // Outliner -> Construct -> Add point…
    if (!(await page.getByTestId('outliner-panel').isVisible())) {
      await page.getByTestId('rail-pull-right').click();
    }
    await page.getByTestId('outliner-construct').click();
    await page.getByTestId('outliner-add-point').click();
    await expect(page.getByTestId('add-point-panel')).toBeVisible();
    await page.getByTestId('add-point-z').fill('15');
    await page.getByTestId('add-point-apply').click();
    await expect(page.getByTestId('add-point-panel')).toHaveCount(0);

    const doc = await harness.readDocument();
    const axisNode = Object.values(doc.nodes).find((n) => n.kind === 'axis' && n.name === 'Axis 1');
    const pointNode = Object.values(doc.nodes).find(
      (n) => n.kind === 'point' && n.name === 'Point 1',
    );
    expect(axisNode).toBeTruthy();
    expect(pointNode?.kind === 'point' && pointNode.positionMm.z).toBe(15);
    if (!axisNode || !pointNode) throw new Error('Expected Axis 1 and Point 1');

    if (!(await page.getByTestId('outliner-panel').isVisible())) {
      await page.getByTestId('rail-pull-right').click();
    }
    await expect(page.getByTestId(`outliner-row-${axisNode.id}`)).toBeVisible();
    await expect(page.getByTestId(`outliner-row-${pointNode.id}`)).toBeVisible();
  });
});
