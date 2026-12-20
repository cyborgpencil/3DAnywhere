import { expect, test, type Page } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  gotoApp,
  type HarnessClient,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function expectOkShapes(harness: HarnessClient, count: number): Promise<void> {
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

async function generateLBracket(page: Page, harness: HarnessClient): Promise<string> {
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-more').click();
  await page.getByTestId('part-more-param-addon').click();
  await expect(page.getByTestId('param-addon-panel')).toBeVisible();
  await page.getByTestId('param-addon-card-l-bracket').click();
  await page.getByTestId('param-addon-configure').click();
  await page.getByTestId('param-addon-generate').click();
  await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
  await expectOkShapes(harness, 1);
  const doc = await harness.readDocument();
  const inst = (doc.parametricObjects ?? []).find((item) => item.definitionId === 'l-bracket');
  if (!inst) throw new Error('Expected generated l-bracket parametric instance');
  return inst.id;
}

async function selectInstanceViaOutliner(page: Page, instanceId: string): Promise<void> {
  await page.getByTestId('rail-pull-right').click();
  await expect(page.getByTestId('outliner-panel')).toBeVisible();
  await page.getByTestId(`outliner-name-param:${instanceId}`).click();
  await page.getByTestId('outliner-close').click();
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
    'data-selected-body-outlines',
    '1',
  );
}

async function reopenInstanceEdit(page: Page, instanceId: string): Promise<void> {
  await page.getByTestId('rail-part-more').click();
  await page.getByTestId('part-more-param-addon').click();
  await page.getByTestId('param-addon-tab-project').click();
  await page.getByTestId(`param-addon-instance-edit-${instanceId}`).click();
  await expect(page.getByTestId('param-addon-ghost-badge')).toBeVisible();
}

async function cubeCenterOffset(page: Page): Promise<{ dx: number; dy: number }> {
  const canvas = await page.getByTestId('app-canvas').boundingBox();
  const cube = await page.getByTestId('view-cube').boundingBox();
  if (!canvas || !cube) throw new Error('missing app-canvas or view-cube');
  return {
    dx: Math.round(cube.x + cube.width / 2 - (canvas.x + canvas.width / 2)),
    dy: Math.round(cube.y + cube.height / 2 - (canvas.y + canvas.height / 2)),
  };
}

async function readAnchor(page: Page, testId: string): Promise<{ x: number; y: number }> {
  const el = page.getByTestId(testId);
  const [x, y] = await Promise.all([
    el.getAttribute('data-anchor-x'),
    el.getAttribute('data-anchor-y'),
  ]);
  return { x: Number(x), y: Number(y) };
}

async function lockTopOrthoView(page: Page): Promise<void> {
  await page.getByTestId('view-cube-ortho').click();
  const cubeCard = page.getByTestId('view-cube-card');
  await expect(cubeCard).toHaveAttribute('data-projection', 'ortho');
  await page.getByTestId('view-cube-face-top').click();
  if ((await cubeCard.getAttribute('data-view-locked')) !== 'top') {
    await page.getByTestId('view-cube-face-top').click();
  }
  await expect(cubeCard).toHaveAttribute('data-view-locked', 'top');
  await expect(cubeCard).toHaveAttribute('data-projection', 'ortho');
}

test.describe('Stale selection highlight and ghost label updates', () => {
  test('desktop: suppresses stale orange outline during live edit and Transform preview, updates Leg B label on edit and orbit, and remaps selection on rebuild', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: false });
    await harness.startKernel();
    await waitForKernel(page);

    const instanceId = await generateLBracket(page, harness);
    await selectInstanceViaOutliner(page, instanceId);

    const initialOutlineId = await page
      .getByTestId('world-view-canvas')
      .getAttribute('data-active-outline-id');
    expect(initialOutlineId).toBeTruthy();

    // Open in Editing with Live ghost ON & X-ray auto: stale orange outline must not remain
    await reopenInstanceEdit(page, instanceId);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-selected-body-outlines',
      '0',
    );

    const legBField = page.getByTestId('param-addon-field-legB');
    await legBField.fill('160');
    await legBField.blur();
    const legBHolesField = page.getByTestId('param-addon-field-legBHoles');
    await legBHolesField.fill('3');
    await legBHolesField.blur();

    const badgeB = page.getByTestId('lbracket-ghost-badge-b');
    await expect(badgeB).toContainText('Leg B · 160 mm · 3×');
    const beforeOrbitBox = await badgeB.boundingBox();
    expect(beforeOrbitBox).toBeTruthy();

    // Middle-drag orbit on empty right half of canvas while L-Bracket panel stays open
    const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
    if (!canvasBox || !beforeOrbitBox) throw new Error('Missing canvas/badge bounding box');
    const orbitX = canvasBox.x + canvasBox.width * 0.72;
    const orbitY = canvasBox.y + canvasBox.height * 0.5;
    await page.mouse.move(orbitX, orbitY);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(orbitX - 90, orbitY + 35, { steps: 6 });
    await page.mouse.up({ button: 'middle' });

    await expect
      .poll(async () => {
        const box = await badgeB.boundingBox();
        if (!box) return 0;
        return Math.hypot(box.x - beforeOrbitBox.x, box.y - beforeOrbitBox.y);
      })
      .toBeGreaterThan(2);

    // Pan (Shift + middle-drag): anchor shifts > 15 px
    const anchorBeforePan = await readAnchor(page, 'lbracket-ghost-badge-b');
    await page.keyboard.down('Shift');
    await page.mouse.move(orbitX, orbitY);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(orbitX + 80, orbitY + 40, { steps: 6 });
    await page.mouse.up({ button: 'middle' });
    await page.keyboard.up('Shift');
    await expect
      .poll(async () => {
        const cur = await readAnchor(page, 'lbracket-ghost-badge-b');
        return Math.hypot(cur.x - anchorBeforePan.x, cur.y - anchorBeforePan.y);
      })
      .toBeGreaterThan(15);

    // Zoom (wheel): distance between Leg A and Leg B anchors changes > 6 px
    const readSpan = async () => {
      const a = await readAnchor(page, 'lbracket-ghost-badge-a');
      const b = await readAnchor(page, 'lbracket-ghost-badge-b');
      return Math.hypot(b.x - a.x, b.y - a.y);
    };
    const spanBeforeZoom = await readSpan();
    await page.mouse.move(orbitX, orbitY);
    await page.mouse.wheel(0, -320);
    await expect.poll(async () => Math.abs((await readSpan()) - spanBeforeZoom)).toBeGreaterThan(6);

    // Top-locked Ortho move: stays locked to top ortho while anchor shifts > 15 px
    await lockTopOrthoView(page);
    const anchorBeforeTopMove = await readAnchor(page, 'lbracket-ghost-badge-b');
    await page.mouse.move(orbitX, orbitY);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(orbitX - 80, orbitY + 45, { steps: 6 });
    await page.mouse.up({ button: 'middle' });
    await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'top');
    await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-projection', 'ortho');
    await expect
      .poll(async () => {
        const cur = await readAnchor(page, 'lbracket-ghost-badge-b');
        return Math.hypot(cur.x - anchorBeforeTopMove.x, cur.y - anchorBeforeTopMove.y);
      })
      .toBeGreaterThan(15);

    // Update & Regenerate: selection remaps cleanly onto rebuilt solid
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await expectOkShapes(harness, 1);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-selected-body-outlines',
      '1',
      { timeout: 15_000 },
    );

    // Move transform: non-zero delta suppresses stale outline behind ghost; Apply restores it
    await page.getByTestId('rail-move').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-selected-body-outlines',
      '1',
    );
    await page.getByTestId('move-x').click();
    await enterNumericValue(page, 'mouse', '25', 'done');
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-selected-body-outlines',
      '0',
    );
    await page.getByTestId('move-apply').click();
    await expect(page.getByTestId('move-panel')).toHaveCount(0);
    await expectOkShapes(harness, 1);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-selected-body-outlines',
      '1',
      { timeout: 15_000 },
    );
    expect(errors).toEqual([]);
  });

  test('inner-screen: Fold layout clears stale outline on live edit, moves Leg B label with camera orbit, and remaps on rebuild', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: false });
      await harness.startKernel();
      await waitForKernel(page);

      const instanceId = await generateLBracket(page, harness);
      await selectInstanceViaOutliner(page, instanceId);

      await reopenInstanceEdit(page, instanceId);
      const panelBox = await page.getByTestId('param-addon-panel').boundingBox();
      expect(panelBox).toBeTruthy();
      if (panelBox) expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(376);

      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-selected-body-outlines',
        '0',
      );

      const legBField = page.getByTestId('param-addon-field-legB');
      await legBField.fill('155');
      await legBField.blur();
      const badgeB = page.getByTestId('lbracket-ghost-badge-b');
      await expect(badgeB).toContainText('Leg B · 155 mm');
      const beforeOrbitBox = await badgeB.boundingBox();
      expect(beforeOrbitBox).toBeTruthy();

      const cubeStart = await cubeCenterOffset(page);
      await driver.drag(cubeStart, { dx: cubeStart.dx - 45, dy: cubeStart.dy + 15 }, 8);
      await expect
        .poll(async () => {
          const box = await badgeB.boundingBox();
          if (!box || !beforeOrbitBox) return 0;
          return Math.hypot(box.x - beforeOrbitBox.x, box.y - beforeOrbitBox.y);
        })
        .toBeGreaterThan(2);

      await page.getByTestId('param-addon-generate').click();
      await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
      await expectOkShapes(harness, 1);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-selected-body-outlines',
        '1',
        { timeout: 15_000 },
      );
      expect(errors).toEqual([]);
    } finally {
      await driver.dispose();
    }
  });
});
