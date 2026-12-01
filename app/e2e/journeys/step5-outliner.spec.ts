import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver } from '../drivers';

test.describe('step 5 outliner and hierarchy journey', () => {
  test('organizes a multi-part project: folder, component, rename, hide, lock, duplicate, search', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await expect(page.getByTestId('rail-slider-str')).toBeVisible();
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      await expect(page.getByTestId('outliner-panel')).toHaveAttribute('data-docked', 'true');
      await expect(page.getByTestId('rail-slider-str')).toHaveCount(0);

      const doc0 = await harness.readDocument();
      const assemblyId = doc0.rootAssemblyId;
      const sketchId = doc0.activeSketchId ?? '';
      expect(sketchId).not.toBe('');

      await page.getByTestId(`outliner-name-${assemblyId}`).click();
      await page.getByTestId('outliner-add-folder').click();
      const afterFolder = await harness.readDocument();
      const folder = Object.values(afterFolder.nodes).find((node) => node.kind === 'folder');
      expect(folder?.name).toBe('Folder 1');
      const folderId = folder?.id ?? '';

      await page.getByTestId(`outliner-more-${folderId}`).click();
      await page.getByTestId(`outliner-rename-${folderId}`).click();
      await page.getByTestId(`outliner-rename-input-${folderId}`).fill('Parts');
      await page.getByTestId(`outliner-rename-input-${folderId}`).press('Enter');
      await expect(page.getByTestId(`outliner-name-${folderId}`)).toContainText('Parts');

      await page.getByTestId(`outliner-name-${assemblyId}`).click();
      await page.getByTestId('outliner-add-component').click();
      const afterComp = await harness.readDocument();
      const components = Object.values(afterComp.nodes).filter((node) => node.kind === 'component');
      expect(components).toHaveLength(2);
      expect(afterComp.activeComponentId).not.toBe(doc0.activeComponentId);

      await page.getByTestId(`outliner-more-${sketchId}`).click();
      await page.getByTestId(`outliner-duplicate-${sketchId}`).click();
      const afterDup = await harness.readDocument();
      const sketches = Object.values(afterDup.nodes).filter((node) => node.kind === 'sketch');
      expect(sketches).toHaveLength(2);
      expect(sketches.some((node) => node.name === 'Sketch 2')).toBe(true);

      await page.getByTestId(`outliner-vis-${folderId}`).click();
      expect(
        afterFolder.nodes[folderId] && (await harness.readDocument()).nodes[folderId]?.visible,
      ).toBe(false);
      await page.getByTestId('outliner-show-all').click();
      expect((await harness.readDocument()).nodes[folderId]?.visible).toBe(true);

      await page.getByTestId(`outliner-lock-${folderId}`).click();
      expect((await harness.readDocument()).nodes[folderId]?.locked).toBe(true);

      await page.getByTestId('outliner-search').fill('Sketch');
      await expect(page.getByTestId(`outliner-name-${sketchId}`)).toBeVisible();
      await expect(page.getByTestId(`outliner-name-${folderId}`)).toHaveCount(0);

      await page.getByTestId('outliner-dock').click();
      await expect(page.getByTestId('outliner-panel')).toHaveAttribute('data-docked', 'false');
      await page.getByTestId('outliner-dock').click();
      await expect(page.getByTestId('outliner-panel')).toHaveAttribute('data-docked', 'true');
      await page.getByTestId('outliner-close').click();
      await expect(page.getByTestId('outliner-panel')).toHaveCount(0);
      await expect(page.getByTestId('rail-slider-str')).toBeVisible();
    } finally {
      await driver.dispose();
    }
  });
});
