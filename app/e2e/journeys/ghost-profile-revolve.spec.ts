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

/** X width of the tool ghost from `data-tool-preview-extent` (`"<x>x<y>"`), or -1 with none. */
function extentX(extent: string | null): number {
  const x = Number((extent ?? '').split('x')[0]);
  return extent && Number.isFinite(x) ? x : -1;
}

/** Sketch OK returns to Select, so activate Circle before drawing each circle. */
async function circleAt(page: Page, driver: InputDriver, dx: number, diameterMm: number) {
  await page.getByTestId('rail-tool-sketch.circle').click();
  await driver.tap({ dx, dy: -40 });
  await page.getByTestId('popup-field-diameter').click();
  await enterNumericValue(page, driver.kind, diameterMm.toFixed(2), 'done');
  await page.getByTestId('tool-popup-apply').click();
}

async function centerOf(page: Page, testId: string, index: number) {
  const box = await page.getByTestId(testId).nth(index).boundingBox();
  if (!box) throw new Error(`${testId} #${String(index)} is not on screen.`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
}

test.describe('Revolve takes a ghosted sketch profile and axis (frame mt-15)', () => {
  test('mouse: a ghost profile click picks it, a ghost line becomes the axis, the preview matches the result', async ({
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
    const canvas = page.getByTestId('world-view-canvas');

    // Sketch 1 on XY (4 px/mm): circles of 10 mm at x = 20 and 20 mm at x = 60, both right of the Y axis.
    await circleAt(page, driver, 80, 10);
    await circleAt(page, driver, 240, 20);
    // Sketch 2 on XY: a vertical line at x = -10 mm (the axis candidate).
    await page.getByTestId('bottom-tab-add').click();
    await page.getByTestId('new-sketch-plane-xy').click();
    await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
    await page.getByTestId('rail-tool-sketch.line').click();
    await driver.tap({ dx: -40, dy: 80 });
    await driver.tap({ dx: -40, dy: -80 });
    await page.getByTestId('tool-popup-apply').click();
    const sketches = childIds(await harness.readDocument(), 'sketch');
    const [sketch1 = '', sketch2 = ''] = sketches;
    expect(sketch2).not.toBe('');

    // Part: both unconsumed sketches stay visible across mode switch (Item 4).
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    await expect(page.getByTestId(`outliner-vis-${sketch1}`)).toHaveAttribute('aria-label', 'Hide');
    await expect(page.getByTestId(`outliner-vis-${sketch2}`)).toHaveAttribute('aria-label', 'Hide');

    // Revolve opens on Sketch 1 with every profile: the ghost spans both circles (about 140 mm).
    await page.getByTestId('rail-part-revolve').click();
    await expect(page.getByTestId('revolve-panel')).toBeVisible();
    await expect(page.getByTestId('status-pill')).toContainText(
      'Revolve · pick a profile or axis',
      {
        timeout: 8000,
      },
    );
    await expect
      .poll(async () => extentX(await canvas.getAttribute('data-tool-preview-extent')), {
        timeout: 90_000,
      })
      .toBeCloseTo(140, -1);
    await expect(page.getByTestId('ghost-profile')).toHaveCount(2);
    await expect(page.getByTestId('ghost-axis')).toHaveCount(1);

    // Hover lights the smaller circle; a click picks it: 1 of 2, and the ghost shrinks to its ring (about 50 mm).
    const first = await centerOf(page, 'ghost-profile', 0);
    const second = await centerOf(page, 'ghost-profile', 1);
    const small = first.box.width < second.box.width ? first : second;
    await page.mouse.move(small.x, small.y);
    await expect(page.locator('[data-testid="ghost-profile"][data-hovered="true"]')).toHaveCount(1);
    await page.mouse.click(small.x, small.y);
    await expect(page.getByTestId('revolve-profile-chip')).toContainText('1 of 2');
    await expect(page.locator('[data-testid^="extrude-region-"][data-picked="true"]')).toHaveCount(
      1,
    );
    await expect
      .poll(async () => extentX(await canvas.getAttribute('data-tool-preview-extent')), {
        timeout: 60_000,
      })
      .toBeCloseTo(50, -1);

    // The ghost line becomes the axis: Sketch 2 · Line 1, the ring is 70 mm wide around x = -10.
    const axis = await centerOf(page, 'ghost-axis', 0);
    await page.mouse.move(axis.x, axis.y);
    await expect(page.getByTestId('ghost-axis')).toHaveAttribute('data-hovered', 'true');
    await page.mouse.click(axis.x, axis.y);
    await expect(page.getByTestId('revolve-axis-chip')).toContainText('Sketch 2 · Line 1');
    await expect(page.getByTestId('ghost-axis')).toHaveAttribute('data-picked', 'true');
    await expect
      .poll(async () => extentX(await canvas.getAttribute('data-tool-preview-extent')), {
        timeout: 60_000,
      })
      .toBeCloseTo(70, -1);
    await expect(canvas).toHaveAttribute('data-tool-preview', 'add');
    await page.screenshot({ path: testInfo.outputPath('mt15-ghost-profile-axis-picked.png') });

    // Apply: one Revolve with only the picked profile and the other sketch's line as axis.
    await expect(page.getByTestId('revolve-apply')).toBeEnabled();
    await page.getByTestId('revolve-apply').click();
    await expect(page.getByTestId('revolve-panel')).toHaveCount(0);
    const revolve = featuresOf(await harness.readDocument()).at(-1);
    expect(revolve?.kind).toBe('revolve');
    if (revolve?.kind !== 'revolve') return;
    expect(revolve.sketchId).toBe(sketch1);
    expect(revolve.profileIds).toHaveLength(1);
    expect(revolve.axis).toMatchObject({ kind: 'line', sketchId: sketch2 });
    await expect(canvas).toHaveAttribute('data-solid-count', '1', { timeout: 60_000 });
    // Pappus: 2 pi * 30 mm * (pi * 5^2 mm2) for the picked circle only.
    const expected = 2 * Math.PI * 30 * Math.PI * 25;
    await expect
      .poll(
        async () => {
          const vol = (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0;
          return Math.abs(vol - expected) / expected <= 0.01;
        },
        { timeout: 60_000 },
      )
      .toBe(true);
    await page.screenshot({ path: testInfo.outputPath('mt15-ghost-profile-axis-applied.png') });

    // Consumed sketch1 auto-hid on Apply (Item 4); hiding sketch2 leaves neither axis nor profile pickable.
    if (!(await page.getByTestId('outliner-panel').isVisible())) {
      await page.getByTestId('rail-pull-right').click();
    }
    await expect(page.getByTestId(`outliner-vis-${sketch1}`)).toHaveAttribute('aria-label', 'Show');
    await page.getByTestId(`outliner-vis-${sketch2}`).click();
    await expect(page.getByTestId(`outliner-vis-${sketch2}`)).toHaveAttribute('aria-label', 'Show');
    await page.getByTestId('rail-part-revolve').click();
    await expect(page.getByTestId('revolve-panel')).toBeVisible();
    await expect(page.getByTestId('ghost-axis')).toHaveCount(0);
    await expect(page.getByTestId('ghost-profile')).toHaveCount(0);
    await expect(page.getByTestId('status-pill')).not.toContainText('pick a profile');
    await page.keyboard.press('Escape');
  });
});
