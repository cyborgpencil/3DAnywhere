import { expect, test, type Locator } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';
import { drawCenteredRect, resetSketchScene } from '../frame-check/scenarios/scenarioHelpers';

const CARD = '[data-testid^="project-card-"]';
const DELETE_BTN = '[data-testid^="project-delete-"]';
const FOLD_GAP_PX = 8;

async function assertCreaseClearAndTouchSize(locator: Locator, creaseX: number): Promise<void> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Missing bounding box on the Project Screen.');
  const clear = box.x + box.width <= creaseX - FOLD_GAP_PX || box.x >= creaseX + FOLD_GAP_PX;
  expect(clear).toBe(true);
  expect(box.height).toBeGreaterThanOrEqual(44 - 1);
  expect(box.width).toBeGreaterThanOrEqual(44 - 1);
}

test.describe('Project Screen (proj-01..06)', () => {
  test('lists projects, creates a named one, reopens the first and keeps it after a reload', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Touch covers the inner screen.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await resetSketchScene(harness);
    await drawCenteredRect(page, driver);

    const screen = page.getByTestId('project-screen');
    await page.getByTestId('bottom-files').click();
    const firstName = (await page.getByTestId('files-project-name').textContent()) ?? '';
    await page.getByTestId('files-projects').click();
    await expect(screen).toBeVisible();
    await expect(page.locator(CARD)).toHaveCount(1);
    await expect(page.locator(CARD).first()).toHaveAttribute('data-current', 'true');
    await expect(screen).toContainText('Open now');
    // The open project's thumbnail is captured when the screen opens (sketch view: the sketch SVG).
    await expect(page.locator('img[data-testid^="project-thumb-"]')).toHaveCount(1);

    // Inner screen: Back, New project and every card sit wholly in one half of the fold.
    const viewport = page.viewportSize();
    if (testInfo.project.name === 'inner-screen-touch' && viewport) {
      const crease = viewport.width / 2;
      for (const target of [
        page.getByTestId('project-screen-back'),
        page.getByTestId('project-new'),
        page.locator(CARD).first(),
        page.getByTestId('project-new-tile'),
      ]) {
        const box = await target.boundingBox();
        if (!box) throw new Error('Missing bounding box on the Project Screen.');
        const clear = box.x + box.width <= crease - FOLD_GAP_PX || box.x >= crease + FOLD_GAP_PX;
        expect(clear).toBe(true);
        expect(box.height).toBeGreaterThanOrEqual(44 - 1);
      }
    }
    await page.screenshot({ path: testInfo.outputPath('project-screen-list.png') });

    // Create a named project: the screen closes and the new project is open.
    await page.getByTestId('project-new').click();
    await expect(page.getByTestId('new-project-dialog')).toBeVisible();
    await page.getByTestId('new-project-name').fill('Journey plate');
    await page.screenshot({ path: testInfo.outputPath('project-screen-new.png') });
    await page.getByTestId('new-project-create').click();
    await expect(screen).toHaveCount(0);
    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-project-name')).toHaveText('Journey plate');

    // The first project is still listed (its picture is not required); open it again.
    await page.getByTestId('files-projects').click();
    await expect(screen).toBeVisible();
    await expect(page.locator(CARD)).toHaveCount(2);
    await expect(page.locator(CARD).first()).toHaveAttribute('data-current', 'true');
    await expect(page.locator(CARD).first()).toContainText('Journey plate');
    await page.locator(`${CARD}[data-current="false"]`).click();
    await expect(screen).toHaveCount(0);
    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-project-name')).toHaveText(firstName);
    await page.keyboard.press('Escape');

    // The reopened project is the one the next launch opens.
    await gotoApp(page);
    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-project-name')).toHaveText(firstName);
  });

  test('Escape and Back return to the open project without changing it', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse keyboard journey.');
    await gotoApp(page);
    await page.getByTestId('bottom-files').click();
    await page.getByTestId('files-projects').click();
    const screen = page.getByTestId('project-screen');
    await expect(screen).toBeVisible();
    await page.getByTestId('project-new').click();
    await expect(page.getByTestId('new-project-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('new-project-dialog')).toHaveCount(0);
    await expect(screen).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(screen).toHaveCount(0);
    await page.getByTestId('bottom-files').click();
    await page.getByTestId('files-projects').click();
    await page.getByTestId('project-screen-back').click();
    await expect(screen).toHaveCount(0);
  });

  test('deletes projects with confirmation, switches away from a deleted active project, and shows empty state on last delete', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Touch covers the inner screen.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await resetSketchScene(harness);
    await drawCenteredRect(page, driver);

    const screen = page.getByTestId('project-screen');
    const openProjects = async () => {
      await page.getByTestId('bottom-files').click();
      await page.getByTestId('files-projects').click();
      await expect(screen).toBeVisible();
      await expect(page.getByTestId('project-grid')).toHaveAttribute('aria-busy', 'false');
    };
    const createNamed = async (name: string) => {
      await page.getByTestId('project-new').click();
      await expect(page.getByTestId('new-project-dialog')).toBeVisible();
      await page.getByTestId('new-project-name').fill(name);
      await page.getByTestId('new-project-create').click();
      await expect(screen).toHaveCount(0);
    };

    await openProjects();
    const firstCard = page.locator(CARD).first();
    const firstId =
      (await firstCard.getAttribute('data-testid'))?.replace('project-card-', '') ?? '';
    const firstName = (await page.getByTestId(`project-name-${firstId}`).textContent()) ?? '';
    await createNamed('Beta Bracket');
    await openProjects();
    await createNamed('Gamma Plate');
    await openProjects();

    await expect(page.locator(CARD)).toHaveCount(3);
    await expect(page.locator(DELETE_BTN)).toHaveCount(3);

    const viewport = page.viewportSize();
    const isInner = testInfo.project.name === 'inner-screen-touch' && viewport !== null;
    const crease = viewport ? viewport.width / 2 : 0;
    if (isInner) {
      await assertCreaseClearAndTouchSize(page.getByTestId(`project-delete-${firstId}`), crease);
    }

    // Cancel keeps the project.
    await page.getByTestId(`project-delete-${firstId}`).click();
    const dialog = page.getByTestId('delete-project-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('delete-project-message')).toContainText(firstName);
    if (isInner) {
      await assertCreaseClearAndTouchSize(dialog, crease);
      await assertCreaseClearAndTouchSize(page.getByTestId('delete-project-cancel'), crease);
      await assertCreaseClearAndTouchSize(page.getByTestId('delete-project-confirm'), crease);
    }
    await page.getByTestId('delete-project-cancel').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(CARD)).toHaveCount(3);

    // Confirming Delete on a non-active project removes it permanently and keeps it gone across reload.
    await page.getByTestId(`project-delete-${firstId}`).click();
    await page.getByTestId('delete-project-confirm').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(CARD)).toHaveCount(2);
    await expect(page.getByTestId(`project-card-${firstId}`)).toHaveCount(0);

    await gotoApp(page);
    await openProjects();
    await expect(page.locator(CARD)).toHaveCount(2);
    await expect(page.getByTestId(`project-card-${firstId}`)).toHaveCount(0);

    // Deleting the active project switches cleanly to the next most recent saved project (Beta Bracket).
    const activeCard = page.locator(`${CARD}[data-current="true"]`);
    const activeId =
      (await activeCard.getAttribute('data-testid'))?.replace('project-card-', '') ?? '';
    await expect(page.getByTestId(`project-name-${activeId}`)).toHaveText('Gamma Plate');
    await page.getByTestId(`project-delete-${activeId}`).click();
    await expect(page.getByTestId('delete-project-message')).toContainText('Gamma Plate');
    await page.getByTestId('delete-project-confirm').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(CARD)).toHaveCount(1);
    await expect(page.locator(CARD).first()).toHaveAttribute('data-current', 'true');
    await expect(page.locator(CARD).first()).toContainText('Beta Bracket');
    await expect(page.getByTestId('project-screen-back')).toContainText('Beta Bracket');

    // Deleting the last saved project shows the empty state and leaves a fresh Untitled workspace.
    const lastId =
      (await page.locator(CARD).first().getAttribute('data-testid'))?.replace(
        'project-card-',
        '',
      ) ?? '';
    await page.getByTestId(`project-delete-${lastId}`).click();
    await expect(page.getByTestId('delete-project-message')).toContainText('Beta Bracket');
    await page.getByTestId('delete-project-confirm').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(CARD)).toHaveCount(0);
    const emptyState = page.getByTestId('project-empty-state');
    await expect(emptyState).toBeVisible();
    if (isInner) {
      await assertCreaseClearAndTouchSize(emptyState, crease);
      await assertCreaseClearAndTouchSize(page.getByTestId('project-empty-new'), crease);
    }

    await page.getByTestId('project-screen-back').click();
    await expect(screen).toHaveCount(0);
    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-project-name')).toHaveText('Untitled.3da');
  });
});
