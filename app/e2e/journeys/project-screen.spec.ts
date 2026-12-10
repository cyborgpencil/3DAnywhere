import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';
import { drawCenteredRect, resetSketchScene } from '../frame-check/scenarios/scenarioHelpers';

const CARD = '[data-testid^="project-card-"]';
const FOLD_GAP_PX = 8;

test.describe('Project Screen (proj-01..04)', () => {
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
});
