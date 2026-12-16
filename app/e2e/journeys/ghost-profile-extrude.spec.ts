import { expect, test, type Page } from '@playwright/test';
import { collectComponentAnd2DSketchIds, type Feature, type ProjectDocument } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  type InputDriver,
  gotoApp,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

function childIds(doc: ProjectDocument, kind: 'sketch' | 'body'): string[] {
  if (kind === 'sketch') {
    const allowed = new Set(collectComponentAnd2DSketchIds(doc));
    return Object.keys(doc.nodes).filter((id) => allowed.has(id));
  }
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  return comp.childIds.filter((id) => doc.nodes[id]?.kind === kind);
}

function featuresOf(doc: ProjectDocument): readonly Feature[] {
  const comp = doc.nodes[doc.activeComponentId];
  return comp?.kind === 'component' ? comp.features : [];
}

function sketchWidthMm(doc: ProjectDocument, id: string): number {
  const node = doc.nodes[id];
  if (node?.kind !== 'sketch') return 0;
  const xs = Object.values(node.entities).flatMap((e) => (e.kind === 'point' ? [e.xMm] : []));
  return Math.max(...xs) - Math.min(...xs);
}

/** X width of the tool ghost from `data-tool-preview-extent` (`"<x>x<y>"`), or -1 with none. */
function extentX(extent: string | null): number {
  const x = Number((extent ?? '').split('x')[0]);
  return extent && Number.isFinite(x) ? x : -1;
}

async function drawAndExtrude(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

/** Sketch OK returns to Select, so activate Circle before drawing each circle. */
async function circleAt(page: Page, driver: InputDriver, dx: number, diameterMm: number) {
  await page.getByTestId('rail-tool-sketch.circle').click();
  await driver.tap({ dx, dy: -40 });
  await page.getByTestId('popup-field-diameter').click();
  await enterNumericValue(page, driver.kind, diameterMm.toFixed(2), 'done');
  await page.getByTestId('tool-popup-apply').click();
}

async function centerOf(page: Page, index: number) {
  const box = await page.getByTestId('ghost-profile').nth(index).boundingBox();
  if (!box) throw new Error('Ghost profile is not on screen.');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
}

test.describe('Extrude takes a ghosted sketch profile (frame mt-06)', () => {
  test('mouse: hover lights a ghost profile, a click picks it, Cut applies it; hidden sketches stay out', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(600_000);
    const driver = await createInputDriver(page, testInfo);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
      timeout: KERNEL_WAIT_MS,
    });
    await drawAndExtrude(page, driver);
    const canvas = page.getByTestId('world-view-canvas');
    await expect(canvas).toHaveAttribute('data-solid-count', '1', { timeout: 60_000 });

    // Sketch 2 on XY: two circles inside the body's footprint.
    const sketch1 = childIds(await harness.readDocument(), 'sketch')[0] ?? '';
    const diameterMm = sketchWidthMm(await harness.readDocument(), sketch1) / 5;
    await page.getByTestId('bottom-tab-add').click();
    await page.getByTestId('new-sketch-plane-xy').click();
    await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
    await circleAt(page, driver, 30, diameterMm);
    await circleAt(page, driver, 90, diameterMm);
    const sketch2 = childIds(await harness.readDocument(), 'sketch')[1] ?? '';
    expect(sketch2).not.toBe('');

    // Part: Sketch 1 (consumed) is hidden, unconsumed Sketch 2 stays visible with eye ON (Item 4).
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    await expect(page.getByTestId(`outliner-vis-${sketch1}`)).toHaveAttribute('aria-label', 'Show');
    await expect(page.getByTestId(`outliner-vis-${sketch2}`)).toHaveAttribute('aria-label', 'Hide');

    // Extrude: the ghost's two profiles are pickable; the pill says so.
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-panel')).toBeVisible();
    await expect(page.getByTestId('status-pill')).toContainText('pick a profile', {
      timeout: 8000,
    });
    await expect(page.getByTestId('ghost-profile')).toHaveCount(2);
    const first = await centerOf(page, 0);
    const second = await centerOf(page, 1);
    await page.mouse.move(first.x, first.y);
    await expect(page.getByTestId('ghost-profile').nth(0)).toHaveAttribute('data-hovered', 'true');
    await page.mouse.click(first.x, first.y);
    await expect(page.getByTestId('extrude-profile')).toHaveText(/· 1 of 2$/);
    await expect(page.getByTestId('status-pill')).toContainText('Extrude · pick a profile');
    await expect(page.locator('[data-testid^="extrude-region-"][data-picked="true"]')).toHaveCount(
      1,
    );
    await page.getByTestId('extrude-op-cut').click();
    // The red tool ghost covers the picked circle only, not both (regression: it drew every profile).
    await expect(canvas).toHaveAttribute('data-tool-preview', 'remove');
    await expect
      .poll(async () => extentX(await canvas.getAttribute('data-tool-preview-extent')), {
        timeout: 60_000,
      })
      .toBeCloseTo(diameterMm, 0);
    await page.screenshot({ path: testInfo.outputPath('mt06-ghost-profile-picked.png') });
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    const cut = featuresOf(await harness.readDocument()).at(-1);
    expect(cut?.kind).toBe('cut');
    if (cut?.kind !== 'cut') return;
    expect(cut.sketchId).toBe(sketch2);
    expect(cut.profileIds).toHaveLength(1);
    await expect(canvas).toHaveAttribute('data-solid-count', '1', { timeout: 60_000 });
    await page.screenshot({ path: testInfo.outputPath('mt06-ghost-profile-cut.png') });
    // Consuming Sketch 2 with Cut hides it automatically; unhide to test Select-mode picking (mt-12).
    if (!(await page.getByTestId('outliner-panel').isVisible())) {
      await page.getByTestId('rail-pull-right').click();
    }
    await expect(page.getByTestId(`outliner-vis-${sketch2}`)).toHaveAttribute('aria-label', 'Show');
    await page.getByTestId(`outliner-vis-${sketch2}`).click();
    await expect(page.getByTestId(`outliner-vis-${sketch2}`)).toHaveAttribute('aria-label', 'Hide');

    // A ghost sketch picked in Select (mt-12) opens Extrude on it with every profile on.
    let picked = false;
    for (const d of [0, 1, -1, 2, 3]) {
      await page.mouse.click(second.box.x + d, second.y);
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      picked = (await page.getByTestId('extrude-profile').count()) === 1;
      if (picked) break;
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    }
    expect(picked).toBe(true);
    await expect(page.getByTestId('extrude-profile')).toHaveText(/· 2 of 2$/);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

    // Eye off: a hidden sketch cannot be picked.
    if (!(await page.getByTestId('outliner-panel').isVisible())) {
      await page.getByTestId('rail-pull-right').click();
    }
    await page.getByTestId(`outliner-vis-${sketch2}`).click();
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-panel')).toBeVisible();
    await expect(page.getByTestId('ghost-profile')).toHaveCount(0);
    await expect(page.getByTestId('status-pill')).not.toContainText('pick a profile');
    await page.keyboard.press('Escape');
  });
});
