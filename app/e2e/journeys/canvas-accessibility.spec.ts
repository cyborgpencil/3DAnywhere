import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';
import { makeSphereMesh, toBinaryStl } from '../perf/meshFixture';

function attachErrorCollector(page: Page): () => void {
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(`pageerror: ${e.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return () => {
    expect(errors).toEqual([]);
  };
}

async function loadPartSphere(page: Page, name: string): Promise<Locator> {
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  const mesh = makeSphereMesh(400);
  await page.getByTestId('file-open-input').setInputFiles({
    name,
    mimeType: 'model/stl',
    buffer: Buffer.from(toBinaryStl(mesh)),
  });
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  const canvas = page.getByTestId('world-view-canvas');
  await expect(canvas).not.toHaveAttribute('data-solid-count', '0', { timeout: 60_000 });
  await expect(canvas).toHaveAttribute('data-webgl-context', 'ready');
  return canvas;
}

test.describe('P2-G canvas accessibility and Outliner keyboard path', () => {
  test('exposes canvas role=img live label, aria-live announcements, and Outliner tree keyboard navigation', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-mouse' && testInfo.project.name !== 'inner-screen-touch',
      'Canvas accessibility runs on desktop and inner-screen layouts.',
    );
    const assertNoErrors = attachErrorCollector(page);
    await gotoApp(page);

    const canvas = await loadPartSphere(page, 'a11y-sphere.stl');
    await expect(canvas).toHaveAttribute('role', 'img');
    await expect(canvas).toHaveAttribute('data-a11y-mode', 'Part');
    await expect(canvas).toHaveAttribute('data-a11y-selection-count', '0');
    await expect(canvas).toHaveAttribute(
      'aria-label',
      /3D viewport — Part mode, 1 body, no selection/,
    );

    const liveStatus = page.getByTestId('a11y-live-status');
    const liveAlert = page.getByTestId('a11y-live-alert');
    await expect(liveStatus).toHaveAttribute('role', 'status');
    await expect(liveStatus).toHaveAttribute('aria-live', 'polite');
    await expect(liveStatus).toContainText('Part mode, no selection');
    await expect(liveAlert).toHaveAttribute('role', 'alert');
    await expect(liveAlert).toHaveAttribute('aria-live', 'assertive');

    const statusBox = await liveStatus.boundingBox();
    const alertBox = await liveAlert.boundingBox();
    expect(statusBox?.width ?? 0).toBeLessThanOrEqual(2);
    expect(statusBox?.height ?? 0).toBeLessThanOrEqual(2);
    expect(alertBox?.width ?? 0).toBeLessThanOrEqual(2);
    expect(alertBox?.height ?? 0).toBeLessThanOrEqual(2);

    // Open Outliner and verify ARIA tree semantics + keyboard navigation path.
    await page.getByTestId('rail-pull-right').click();
    const outlinerPanel = page.getByTestId('outliner-panel');
    const outlinerTree = page.getByTestId('outliner-list');
    await expect(outlinerPanel).toBeVisible();
    await expect(outlinerTree).toHaveAttribute('role', 'tree');
    await expect(outlinerTree.locator('[role="treeitem"]').first()).toBeVisible();

    await outlinerPanel.focus();
    await outlinerPanel.press('End');

    await expect(canvas).toHaveAttribute('data-a11y-selection-count', '1');
    await expect(canvas).toHaveAttribute('aria-label', /1 selected/);
    await expect(liveStatus).toContainText('1 selected in Part mode');

    // Navigate back to top row via Home + ArrowDown without touching the canvas.
    await outlinerPanel.press('Home');
    await outlinerPanel.press('ArrowDown');
    await expect(outlinerTree).toHaveAttribute('aria-activedescendant', /outliner-row-/);

    // Trigger a tool/view result toast and verify aria-live="polite" announces it.
    await page.getByTestId('outliner-close').click();
    await expect(outlinerPanel).toHaveCount(0);
    await page.getByTestId('view-cube-look-at').click();
    await expect(liveStatus).toContainText(/Looking at /);

    // Switch back to Sketch mode and verify both canvas aria-label and live region update.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-sketch').click();
    await expect(canvas).toHaveAttribute('data-a11y-mode', 'Sketch');
    await expect(canvas).toHaveAttribute('aria-label', /3D viewport — Sketch mode/);
    await expect(liveStatus).toContainText('Sketch mode');

    if (testInfo.project.name === 'desktop-mouse') {
      await page.getByTestId('app-canvas').click({ position: { x: 400, y: 200 } });
      await page.keyboard.press('F1');
      await expect(page.getByTestId('shortcut-help-outliner-a11y')).toContainText(
        'Outliner keyboard path',
      );
      await page.keyboard.press('Escape');
    }

    assertNoErrors();
  });
});
