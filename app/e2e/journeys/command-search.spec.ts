import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

test.describe('CommandSearch RECENT & disabled-reason rows', () => {
  test('desktop-mouse: RECENT max 3, disabled reason row cannot run, No matching commands, Esc closes', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      const runCmd = async (label: string, testId: string): Promise<void> => {
        // Switch to Select on the right rail so numeric Line options input is unfocused for `/`.
        await page.getByRole('button', { name: 'Select', exact: true }).click();
        await page.keyboard.press('/');
        await expect(page.getByTestId('command-search')).toBeVisible();
        await page.getByTestId('command-search-input').fill(label);
        await page.getByTestId(testId).click();
        await expect(page.getByTestId('command-search')).toHaveCount(0);
      };

      await runCmd('Line', 'command-search-item-tool.line');
      await runCmd('Rectangle', 'command-search-item-tool.rect');
      await runCmd('Circle', 'command-search-item-tool.circle');
      await runCmd('Fit all', 'command-search-item-view.fitAll');

      // Empty query pins up to 3 most-recent commands under RECENT.
      await page.getByRole('button', { name: 'Select', exact: true }).click();
      await page.keyboard.press('Control+k');
      await expect(page.getByTestId('command-search-recent-hd')).toHaveText('RECENT');
      const rows = page.locator('[data-testid="command-search"] [role="menuitem"]');
      await expect(rows.nth(0)).toHaveAttribute('data-testid', 'command-search-item-view.fitAll');
      await expect(rows.nth(1)).toHaveAttribute('data-testid', 'command-search-item-tool.circle');
      await expect(rows.nth(2)).toHaveAttribute('data-testid', 'command-search-item-tool.rect');
      await expect(rows.nth(3)).toHaveAttribute('data-testid', 'command-search-item-tool.line');

      // Disabled row keeps inline reason + shortcut and cannot execute on click or Enter.
      await page.getByTestId('command-search-input').fill('Boolean');
      const boolRow = page.getByTestId('command-search-item-tool.boolean');
      await expect(boolRow).toHaveAttribute('aria-disabled', 'true');
      await expect(page.getByTestId('command-search-reason-tool.boolean')).toHaveText(
        'Needs 2 solid bodies',
      );
      await boolRow.click({ force: true });
      await expect(page.getByTestId('command-search')).toBeVisible();
      await page.getByTestId('command-search-input').press('Enter');
      await expect(page.getByTestId('command-search')).toBeVisible();

      // Unmatched query renders "No matching commands" while Esc closes cleanly.
      await page.getByTestId('command-search-input').fill('notacommandxyz');
      await expect(page.getByTestId('command-search-empty')).toHaveText('No matching commands');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('command-search')).toHaveCount(0);
    } finally {
      await driver.dispose();
    }
  });

  test('inner-screen-touch: opens from Settings > Command search with crease-safe bounds and disabled rows', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('rail-settings').click();
    await page.getByTestId('settings-command-search').click();
    const dlg = page.getByTestId('command-search');
    await expect(dlg).toBeVisible();
    const box = await dlg.boundingBox();
    if (!box) throw new Error('command-search missing bounding box');
    // Stays wholly in right half clear of x=376 dp fold crease.
    expect(box.x).toBeGreaterThanOrEqual(384);
    await page.getByTestId('command-search-input').fill('Boolean');
    await expect(page.getByTestId('command-search-item-tool.boolean')).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await page.getByTestId('command-search-item-tool.boolean').click({ force: true });
    await expect(dlg).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
  });
});
