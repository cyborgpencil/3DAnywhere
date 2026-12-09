import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.OUTLINER_SHOT_DIR ?? '';

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function expectShapeCount(harness: HarnessClient, count: number): Promise<void> {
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

test.describe('Outliner options desktop and inner screen', () => {
  test('desktop: filters, collapse caret, right-click unclamped menu, rename Esc, folder reparent, delete & undo', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(600_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    // Draw rectangle and extrude to create a body + sketch + component.
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: 0, dy: 0 });
    await driver.tap({ dx: 120, dy: -80 });
    await page.getByTestId('tool-popup-apply').click();
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expectShapeCount(harness, 1);

    // Open Outliner and add a folder.
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    await page.getByTestId('outliner-add-folder').click();

    const doc = await harness.readDocument();
    const compId = doc.activeComponentId;
    const bodyNode = Object.values(doc.nodes).find((n) => n.kind === 'body');
    const folderNode = Object.values(doc.nodes).find(
      (n) => n.kind === 'folder' && n.role !== 'images',
    );
    const sketchNode = Object.values(doc.nodes).find((n) => n.kind === 'sketch');
    expect(bodyNode).toBeTruthy();
    expect(folderNode).toBeTruthy();
    expect(sketchNode).toBeTruthy();
    if (!bodyNode || !folderNode || !sketchNode) throw new Error('Expected nodes missing');

    // Filter chips & search clear.
    await page.getByTestId('outliner-filter-bodies').click();
    await expect(page.getByTestId(`outliner-row-${bodyNode.id}`)).toBeVisible();
    await expect(page.getByTestId(`outliner-row-${sketchNode.id}`)).toHaveCount(0);
    await page.getByTestId('outliner-filter-all').click();
    await page.getByTestId('outliner-search').fill(bodyNode.name);
    await expect(page.getByTestId(`outliner-row-${bodyNode.id}`)).toBeVisible();
    await page.getByTestId('outliner-search-clear').click();
    await expect(page.getByTestId('outliner-search')).toHaveValue('');

    // Collapse / expand caret.
    await page.getByTestId(`outliner-toggle-${compId}`).click();
    await expect(page.getByTestId(`outliner-row-${bodyNode.id}`)).toHaveCount(0);
    await page.getByTestId(`outliner-toggle-${compId}`).click();
    await expect(page.getByTestId(`outliner-row-${bodyNode.id}`)).toBeVisible();

    // Right-click lower row: verify full unclamped menu including Lock, Rename, Delete.
    await page.getByTestId(`outliner-row-${bodyNode.id}`).click({ button: 'right' });
    const menu = page.getByTestId(`outliner-menu-${bodyNode.id}`);
    await expect(menu).toBeVisible();
    await expect(page.getByTestId(`outliner-menu-lock-${bodyNode.id}`)).toBeVisible();
    await expect(page.getByTestId(`outliner-rename-${bodyNode.id}`)).toBeVisible();
    await expect(page.getByTestId(`outliner-delete-${bodyNode.id}`)).toBeVisible();
    const menuBox = await menu.boundingBox();
    expect(menuBox).not.toBeNull();
    if (menuBox) {
      expect(menuBox.y).toBeGreaterThanOrEqual(4);
      expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(716);
    }

    if (SHOT_DIR.length > 0) {
      await page.screenshot({ path: `${SHOT_DIR}/desktop-outliner-options.png` });
    }

    // Rename Escape cancels without closing Outliner, then Enter commits.
    await page.getByTestId(`outliner-rename-${bodyNode.id}`).click();
    const renameInput = page.getByTestId(`outliner-rename-input-${bodyNode.id}`);
    await renameInput.fill('Temp Name');
    await renameInput.press('Escape');
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    await expect(page.getByTestId(`outliner-name-${bodyNode.id}`)).toHaveText(bodyNode.name);

    await page.getByTestId(`outliner-row-${bodyNode.id}`).click({ button: 'right' });
    await page.getByTestId(`outliner-rename-${bodyNode.id}`).click();
    await page.getByTestId(`outliner-rename-input-${bodyNode.id}`).fill('Mount Plate');
    await page.getByTestId(`outliner-rename-input-${bodyNode.id}`).press('Enter');
    await expect(page.getByTestId(`outliner-name-${bodyNode.id}`)).toHaveText('Mount Plate');

    // Lock + unlock via menu and icon.
    await page.getByTestId(`outliner-row-${bodyNode.id}`).click({ button: 'right' });
    await page.getByTestId(`outliner-menu-lock-${bodyNode.id}`).click();
    await expect(page.getByTestId(`outliner-lock-${bodyNode.id}`)).toHaveAttribute(
      'data-locked',
      'true',
    );
    await page.getByTestId(`outliner-lock-${bodyNode.id}`).click();
    await expect(page.getByTestId(`outliner-lock-${bodyNode.id}`)).toHaveAttribute(
      'data-locked',
      'false',
    );

    // Move body into plain folder.
    await page.getByTestId(`outliner-row-${bodyNode.id}`).click({ button: 'right' });
    await page.getByTestId(`outliner-move-to-${bodyNode.id}-${folderNode.id}`).click();
    const docAfterMove = await harness.readDocument();
    expect(docAfterMove.nodes[bodyNode.id]?.parentId).toBe(folderNode.id);

    // Delete body removes 3D solid too; Undo restores both.
    await page.getByTestId(`outliner-row-${bodyNode.id}`).click({ button: 'right' });
    await page.getByTestId(`outliner-delete-${bodyNode.id}`).click();
    await expect(page.getByTestId(`outliner-row-${bodyNode.id}`)).toHaveCount(0);
    await expectShapeCount(harness, 0);

    await page.getByTestId('rail-undo').click();
    await expect(page.getByTestId(`outliner-row-${bodyNode.id}`)).toBeVisible();
    await expectShapeCount(harness, 1);
  });

  test('inner-screen: Outliner clears fold crease, keeps ... unclipped, and opens touch long-press menu', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(600_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -60, dy: 0 });
    await driver.tap({ dx: 20, dy: -60 });
    await page.getByTestId('tool-popup-apply').click();
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expectShapeCount(harness, 1);

    await page.getByTestId('rail-pull-right').click();
    const panel = page.getByTestId('outliner-panel');
    await expect(panel).toBeVisible();

    const doc = await harness.readDocument();
    const bodyNode = Object.values(doc.nodes).find((n) => n.kind === 'body');
    expect(bodyNode).toBeTruthy();
    if (!bodyNode) throw new Error('Expected body node');

    const panelBox = await panel.boundingBox();
    const moreBox = await page.getByTestId(`outliner-more-${bodyNode.id}`).boundingBox();
    expect(panelBox).not.toBeNull();
    expect(moreBox).not.toBeNull();
    if (panelBox && moreBox) {
      expect(panelBox.x).toBeGreaterThanOrEqual(380);
      expect(moreBox.x).toBeGreaterThanOrEqual(380);
      expect(moreBox.x + moreBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width + 1);
    }

    // Trigger 450 ms touch hold on the row name to open the touch menu.
    const rowName = page.getByTestId(`outliner-name-${bodyNode.id}`);
    const rowNameBox = await rowName.boundingBox();
    if (!rowNameBox) throw new Error('Missing rowName bounding box');
    await rowName.dispatchEvent('pointerdown', {
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
      clientX: rowNameBox.x + rowNameBox.width / 2,
      clientY: rowNameBox.y + rowNameBox.height / 2,
    });
    await page.waitForTimeout(500);
    await rowName.dispatchEvent('pointerup', {
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
      clientX: rowNameBox.x + rowNameBox.width / 2,
      clientY: rowNameBox.y + rowNameBox.height / 2,
    });

    const menu = page.getByTestId(`outliner-menu-${bodyNode.id}`);
    await expect(menu).toBeVisible();
    await expect(page.getByTestId(`outliner-delete-${bodyNode.id}`)).toBeVisible();
    const menuBox = await menu.boundingBox();
    expect(menuBox).not.toBeNull();
    if (menuBox) {
      expect(menuBox.x).toBeGreaterThanOrEqual(380);
      expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(831);
    }

    if (SHOT_DIR.length > 0) {
      await page.screenshot({ path: `${SHOT_DIR}/inner-outliner-options.png` });
    }
  });
});
