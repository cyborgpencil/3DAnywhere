import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import { createHarnessClient, createInputDriver, type InputDriver } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

function childIds(doc: ProjectDocument, kind: 'sketch' | 'body'): string[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  return comp.childIds.filter((id) => doc.nodes[id]?.kind === kind);
}

async function drawAndExtrude(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.rect').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

test.describe('mode transitions: auto-hide and ghost on unhide', () => {
  test('Part hides sketches, Sketch hides bodies, the Outliner eye ghosts them, switching resets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(600_000);
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
      timeout: KERNEL_WAIT_MS,
    });
    await drawAndExtrude(page, driver);
    const canvas = page.getByTestId('world-view-canvas');
    await expect(canvas).toHaveAttribute('data-solid-count', '1', { timeout: 60_000 });
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    const doc = await harness.readDocument();
    const sketchId = childIds(doc, 'sketch')[0] ?? '';
    const bodyId = childIds(doc, 'body')[0] ?? '';
    expect(sketchId).not.toBe('');
    expect(bodyId).not.toBe('');
    const vis = (id: string) => page.getByTestId(`outliner-vis-${id}`);
    const tag = (id: string) => page.getByTestId(`outliner-tag-${id}`);

    // Part: the sketch is auto-hidden (eye off, tag), the body is drawn normally.
    await expect(tag(sketchId)).toHaveText('auto-hidden');
    await expect(vis(sketchId)).toHaveAttribute('aria-label', 'Show');
    await expect(tag(bodyId)).toHaveCount(0);
    await expect(canvas).toHaveAttribute('data-ghost-lines', '0');
    await page.screenshot({ path: testInfo.outputPath('mt-part-auto-hidden.png') });

    // Eye on: the sketch is drawn ghosted; the document is untouched (no flag change, no undo step).
    const docBefore = await harness.readDocument();
    await vis(sketchId).click();
    await expect(tag(sketchId)).toHaveText('ghosted');
    await expect(vis(sketchId)).toHaveAttribute('aria-label', 'Hide');
    await expect(canvas).toHaveAttribute('data-ghost-lines', '4');
    expect(await harness.readDocument()).toEqual(docBefore);
    await page.screenshot({ path: testInfo.outputPath('mt-part-sketch-ghosted.png') });

    // Eye off again auto-hides it.
    await vis(sketchId).click();
    await expect(tag(sketchId)).toHaveText('auto-hidden');
    await expect(canvas).toHaveAttribute('data-ghost-lines', '0');

    // Sketch mode: the body is auto-hidden and not drawn.
    await vis(sketchId).click();
    await expect(tag(sketchId)).toHaveText('ghosted');
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-sketch').click();
    await expect(tag(bodyId)).toHaveText('auto-hidden');
    await expect(vis(bodyId)).toHaveAttribute('aria-label', 'Show');
    await expect(tag(sketchId)).toHaveCount(0);
    await expect(canvas).toHaveAttribute('data-solid-count', '0');

    // Eye on: the body is ghosted (drawn faint), not picked, visible once the view is orbited.
    await vis(bodyId).click();
    await expect(tag(bodyId)).toHaveText('ghosted');
    await expect(canvas).toHaveAttribute('data-solid-count', '1');
    await expect(canvas).toHaveAttribute('data-ghost-solids', '1');
    await driver.viewOrbit({ dx: 0, dy: 60 }, { dx: 140, dy: 50 }, 12);
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
    await page.screenshot({ path: testInfo.outputPath('mt-sketch-body-ghosted.png') });

    // Back to Part, then Sketch again: every ghost is reset to auto-hidden.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(tag(sketchId)).toHaveText('auto-hidden');
    await expect(canvas).toHaveAttribute('data-ghost-lines', '0');
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-sketch').click();
    await expect(tag(bodyId)).toHaveText('auto-hidden');
    await expect(canvas).toHaveAttribute('data-ghost-solids', '0');
    await expect(canvas).toHaveAttribute('data-solid-count', '0');
  });
});
