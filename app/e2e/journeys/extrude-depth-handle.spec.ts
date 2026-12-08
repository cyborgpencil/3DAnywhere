import { expect, test } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';

// Frames design/panel-behaviour pb-01 / pb-02: dragging the on-canvas grip previews a new depth live.
test('dragging the Extrude depth handle changes Depth live and OK applies it', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-mouse', 'mouse drag journey (desktop first)');
  await gotoApp(page);
  const harness = createHarnessClient(page);
  const driver = await createInputDriver(page, testInfo);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -60, dy: 40 });
  await driver.tap({ dx: 60, dy: -40 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: 60_000,
  });
  const grip = page.getByTestId('extrude-depth-grip');
  await expect(grip).toBeVisible();
  await expect(page.getByTestId('extrude-distance')).toContainText('10.00');
  const box = await grip.boundingBox();
  if (!box) throw new Error('no grip box');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 30, { steps: 5 });
  await expect(page.getByTestId('extrude-depth-handle')).toHaveAttribute('data-dragging', 'true');
  await expect(page.getByTestId('extrude-depth-chip')).toBeVisible();
  await page.mouse.move(x, y - 60, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId('extrude-distance')).not.toContainText('10.00');
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
  const doc = await harness.readDocument();
  const comp = doc.nodes[doc.activeComponentId];
  const first = comp?.kind === 'component' ? comp.features[0] : undefined;
  expect(first && 'distanceMm' in first ? first.distanceMm : 0).toBeGreaterThan(10);
});
