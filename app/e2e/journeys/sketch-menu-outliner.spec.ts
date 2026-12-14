import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

const SHOT_DIR = process.env.SKETCH_MENU_OUTLINER_SHOT_DIR ?? '';
const FOLD_CREASE_X = 376;
const FOLD_GAP_PX = 8;

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

test.describe('Sketch New/Send sketch & Outliner Add here', () => {
  test('Part Sketch New sketch, Sketch Send sketch move + Undo, and Outliner hold Add here preserve selection', async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    const isInner = testInfo.project.name === 'inner-screen-touch';

    try {
      await gotoApp(page);
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      // 1. Draw a circle and a separate line in Sketch 1, applying both cleanly.
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: -70, dy: 0 });
      await driver.tap({ dx: -30, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      await expect(page.getByTestId('tool-popup')).toHaveCount(0);

      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 60, dy: -40 });
      await driver.tap({ dx: 60, dy: 40 });
      await page.getByTestId('tool-popup-apply').click();
      await expect(page.getByTestId('tool-popup')).toHaveCount(0);

      // 2. While still in initial Sketch view, verify rail New sketch exists, select circle, open Send sketch popup.
      await expect(page.getByTestId('rail-new-sketch')).toBeVisible();
      await page.getByTestId('rail-select').click();
      await driver.tap({ dx: -30, dy: 0 });
      await expect
        .poll(async () => (await harness.readHarnessState()).sketchSelection?.entityIds.length ?? 0)
        .toBeGreaterThan(0);

      await page.getByTestId('rail-modify').click();
      await expect(page.getByTestId('modify-send-sketch')).toBeVisible();
      await page.getByTestId('modify-send-sketch').click();

      const sendPopup = page.getByTestId('send-sketch-popup');
      await expect(sendPopup).toBeVisible();
      await expect(page.getByTestId('send-sketch-target-new')).toBeVisible();
      if (isInner) {
        const box = await sendPopup.boundingBox();
        if (!box) throw new Error('Expected Send sketch popup box');
        expect(box.x).toBeGreaterThanOrEqual(FOLD_CREASE_X + FOLD_GAP_PX);
        const targetBox = await page.getByTestId('send-sketch-target-new').boundingBox();
        expect(targetBox?.height ?? 0).toBeGreaterThanOrEqual(43);
      }
      await saveShot(
        page,
        isInner ? 'app-05-inner-send-popup.png' : 'app-02-desktop-send-popup.png',
      );

      // Send circle into + New sketch -> verify source lost circle and new active sketch received it.
      const beforeDoc = await harness.readDocument();
      const sourceSketchId = beforeDoc.activeSketchId;
      if (!sourceSketchId) throw new Error('Expected active source sketch');

      await page.getByTestId('send-sketch-target-new').click();
      await expect(sendPopup).toHaveCount(0);
      await expect(page.getByTestId('toast-bar')).toContainText('Sent 1 entity to');

      const afterMoveDoc = await harness.readDocument();
      const newSketchId = afterMoveDoc.activeSketchId;
      expect(newSketchId).toBeTruthy();
      expect(newSketchId).not.toBe(sourceSketchId);
      const sourceEnts = Object.values(
        (
          afterMoveDoc.nodes[sourceSketchId] as
            { entities?: Record<string, { kind: string }> } | undefined
        )?.entities ?? {},
      );
      expect(sourceEnts.some((e) => e.kind === 'circle')).toBe(false);
      expect(sourceEnts.some((e) => e.kind === 'line')).toBe(true);

      // 1-step Undo restores both entities into sourceSketchId.
      await page.getByTestId('rail-undo').click();
      await expect
        .poll(async () => {
          const doc = await harness.readDocument();
          const ents = Object.values(
            (
              doc.nodes[sourceSketchId] as
                { entities?: Record<string, { kind: string }> } | undefined
            )?.entities ?? {},
          );
          return ents.some((e) => e.kind === 'circle') && doc.activeSketchId === sourceSketchId;
        })
        .toBe(true);

      // 3. Switch to Part mode and verify Part Sketch flyout has New sketch (at top) and Send sketch…
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-sketch').click();
      await expect(page.getByTestId('part-sketch-flyout')).toBeVisible();
      await expect(page.getByTestId('part-sketch-new')).toBeVisible();
      await expect(page.getByTestId('part-sketch-send')).toBeVisible();
      await saveShot(
        page,
        isInner ? 'app-04-inner-part-flyout.png' : 'app-01-desktop-part-flyout.png',
      );

      await page.getByTestId('part-sketch-new').click();
      await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);

      // 4. Outliner: create Folder 1, select Sketch 1, hold/right-click Folder 1 -> Add here preserves selection & reparents.
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      await page.getByTestId('outliner-add-folder').click();

      let folderId = '';
      await expect
        .poll(async () => {
          const doc = await harness.readDocument();
          const folder = Object.values(doc.nodes).find(
            (n) => n.kind === 'folder' && n.name === 'Folder 1',
          );
          folderId = folder?.id ?? '';
          return folderId;
        })
        .not.toBe('');

      await page.getByTestId(`outliner-name-${sourceSketchId}`).click();
      await expect(page.getByTestId(`outliner-row-${sourceSketchId}`)).toHaveAttribute(
        'data-selected',
        'true',
      );

      const folderRow = page.getByTestId(`outliner-row-${folderId}`);
      if (isInner) {
        const fBox = await folderRow.boundingBox();
        if (!fBox) throw new Error('Expected Folder 1 row box');
        const cx = fBox.x + fBox.width / 2;
        const cy = fBox.y + fBox.height / 2;
        await folderRow.dispatchEvent('pointerdown', {
          pointerType: 'touch',
          pointerId: 11,
          clientX: cx,
          clientY: cy,
          bubbles: true,
        });
        await page.waitForTimeout(500);
        await folderRow.dispatchEvent('pointerup', {
          pointerType: 'touch',
          pointerId: 11,
          clientX: cx,
          clientY: cy,
          bubbles: true,
        });
      } else {
        await folderRow.click({ button: 'right' });
      }

      const addHereItem = page.getByTestId(`outliner-menu-add-here-${folderId}`);
      await expect(addHereItem).toBeVisible();
      // Holding Folder 1 must keep sourceSketchId selected.
      await expect(page.getByTestId(`outliner-row-${sourceSketchId}`)).toHaveAttribute(
        'data-selected',
        'true',
      );
      if (isInner) {
        const addBox = await addHereItem.boundingBox();
        if (!addBox) throw new Error('Expected Add here menu item box');
        expect(addBox.height).toBeGreaterThanOrEqual(43);
        const clearsFold =
          addBox.x + addBox.width <= FOLD_CREASE_X - FOLD_GAP_PX ||
          addBox.x >= FOLD_CREASE_X + FOLD_GAP_PX;
        expect(clearsFold).toBe(true);
      }
      await saveShot(
        page,
        isInner ? 'app-06-inner-outliner-add-here.png' : 'app-03-desktop-outliner-add-here.png',
      );

      await addHereItem.click();
      await expect
        .poll(async () => {
          const doc = await harness.readDocument();
          return doc.nodes[sourceSketchId]?.parentId ?? null;
        })
        .toBe(folderId);

      // 1-step Undo restores previous parent.
      await page.getByTestId('rail-undo').click();
      await expect
        .poll(async () => {
          const doc = await harness.readDocument();
          return doc.nodes[sourceSketchId]?.parentId ?? null;
        })
        .not.toBe(folderId);
    } finally {
      await driver.dispose();
    }
  });
});
