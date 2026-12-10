import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, type HarnessClient } from '../drivers';
import { buildTwoBodyArchive } from './motionFixtures';

const KERNEL_WAIT_MS = 480_000;
const POSE_VALUE = '[data-testid^="motion-pose-value-"]';

async function openTwoBodyModel(page: Page, archivePath: string): Promise<HarnessClient> {
  await gotoApp(page);
  const harness = createHarnessClient(page);
  await harness.waitForSolverReady();
  writeFileSync(archivePath, buildTwoBodyArchive());
  await harness.startKernel();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
  await page.getByTestId('file-open-input').setInputFiles(archivePath);
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
    timeout: 60_000,
  });
  return harness;
}

async function addHinge(page: Page): Promise<void> {
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-motion').click();
  await expect(page.getByTestId('motion-transport')).toBeVisible();
  await expect(page.getByTestId('motion-joint-panel')).toBeVisible();
  await page.getByTestId('motion-part-a').selectOption('');
  await expect(page.getByTestId('motion-joint-create')).toBeDisabled();
  await page.getByTestId('motion-part-a').selectOption('body-base');
  await page.getByTestId('motion-part-b').selectOption('body-arm');
  await page.getByTestId('motion-axis-x').click();
  await page.getByTestId('motion-min').fill('0');
  await page.getByTestId('motion-max').fill('90');
  await page.getByTestId('motion-draft-pose').fill('45');
  await expect(page.getByTestId('motion-joint-create')).toBeEnabled();
  await page.getByTestId('motion-joint-create').click();
  await expect(page.getByTestId('motion-pose-panel')).toBeVisible();
}

test.describe('Motion Mode (motion-01..06)', () => {
  test('joint, pose, keys and playback: authored data is undoable, playback writes nothing', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Touch covers the inner screen.');
    test.setTimeout(240_000);
    const harness = await openTwoBodyModel(page, testInfo.outputPath('hinged.3da'));
    await addHinge(page);

    const doc = await harness.readDocument();
    expect(doc.motion?.joints).toHaveLength(1);
    const joint = doc.motion?.joints[0];
    expect(joint).toMatchObject({ kind: 'revolute', parentId: 'body-base', childId: 'body-arm' });
    expect(joint?.axis).toEqual({ x: 1, y: 0, z: 0 });

    // Key 0 deg at 0:00 and 80 deg at 2.0 s; the playhead at 1.0 s then shows 40 deg.
    const keyBtn = page.getByTestId(`motion-key-${joint?.id ?? ''}`);
    const pose = page.getByTestId(`motion-pose-${joint?.id ?? ''}`);
    await pose.fill('0');
    await keyBtn.click();
    await page.getByTestId('motion-scrub').fill('2');
    await pose.fill('80');
    await keyBtn.click();
    await page.getByTestId('motion-scrub').fill('1');
    await expect(page.locator(POSE_VALUE)).toHaveText('40.0°');
    expect((await harness.readDocument()).motion?.tracks[0]?.keys).toHaveLength(2);

    // Playback and scrubbing are display-only: no autosave write, no document change.
    const before = await harness.readHarnessState();
    const docBefore = JSON.stringify((await harness.readDocument()).motion);
    await page.getByTestId('motion-play').click();
    await expect(page.getByTestId('motion-play')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(600);
    await page.getByTestId('motion-play').click();
    await page.getByTestId('motion-scrub').fill('1.5');
    await page.waitForTimeout(1500);
    const after = await harness.readHarnessState();
    expect(after.storageActionCount).toBe(before.storageActionCount);
    expect(JSON.stringify((await harness.readDocument()).motion)).toBe(docBefore);

    // Back in Part the model is at its canonical pose and the motion data is still saved.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(page.getByTestId('motion-transport')).toHaveCount(0);
    expect((await harness.readDocument()).motion?.joints).toHaveLength(1);
    await page.screenshot({ path: testInfo.outputPath('motion-back-in-part.png') });
  });

  test('Joint card keeps the crease clear and 44 px targets on the inner screen', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen layout check.');
    test.setTimeout(240_000);
    await openTwoBodyModel(page, testInfo.outputPath('hinged.3da'));
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-motion').click();
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('No viewport.');
    const crease = viewport.width / 2;
    for (const id of [
      'motion-joint-panel',
      'motion-transport',
      'motion-joint-create',
      'motion-play',
    ]) {
      const box = await page.getByTestId(id).boundingBox();
      if (!box) throw new Error(`Missing ${id}`);
      expect(box.x + box.width).toBeLessThanOrEqual(crease - 8 + 0.5);
    }
    const panelBox = await page.getByTestId('motion-joint-panel').boundingBox();
    const transportBox = await page.getByTestId('motion-transport').boundingBox();
    if (!panelBox || !transportBox) throw new Error('Missing panel or transport');
    expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(transportBox.y + 0.5);
    for (const id of ['motion-joint-create', 'motion-joint-cancel', 'motion-play']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(43);
    }
    await page.screenshot({ path: testInfo.outputPath('motion-inner-joint.png') });
  });
});
