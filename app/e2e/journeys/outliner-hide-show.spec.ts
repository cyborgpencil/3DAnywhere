import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import { createHarnessClient, createInputDriver, gotoApp, type InputDriver } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.OUTLINER_HIDE_SHOT_DIR ?? '';

async function saveShot(page: Page, filename: string): Promise<void> {
  if (SHOT_DIR.length === 0) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: `${SHOT_DIR}/${filename}` });
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function openOutliner(page: Page): Promise<void> {
  if (!(await page.getByTestId('outliner-panel').isVisible())) {
    await page.getByTestId('rail-pull-right').click();
  }
  await expect(page.getByTestId('outliner-panel')).toBeVisible();
}

async function createStandardBody(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap({ dx: -220, dy: 40 });
  await driver.tap({ dx: -120, dy: -40 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.rect').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
    timeout: 60_000,
  });
}

async function createConstructionPlaneAndEnclosure(
  page: Page,
  harness: ReturnType<typeof createHarnessClient>,
): Promise<void> {
  await openOutliner(page);
  await page.getByTestId('outliner-construct').click();
  await page.getByTestId('outliner-add-plane').click();
  await expect(page.getByTestId('add-plane-panel')).toBeVisible();
  await page.getByTestId('add-plane-offset-input').fill('25');
  await page.getByTestId('add-plane-apply').click();
  await expect(page.getByTestId('add-plane-panel')).toHaveCount(0);

  await page.getByTestId('rail-part-more').click();
  await page.getByTestId('part-more-param-addon').click();
  await expect(page.getByTestId('param-addon-panel')).toBeVisible();
  await page.getByTestId('param-addon-def-parametric-enclosure').click();
  await page.getByTestId('param-addon-configure').click();
  await page.getByTestId('param-addon-generate').click();
  await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);

  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        return model?.status === 'ok' && model.shapes.length >= 6 ? model.shapes.length : 0;
      },
      { timeout: 120_000 },
    )
    .toBeGreaterThanOrEqual(6);
  await page.getByTestId('view-cube-fit').click();
  await page.waitForTimeout(200);
}

function findNodeIds(doc: ProjectDocument): {
  readonly body1Id: string;
  readonly plane1Id: string;
  readonly sketch1Id: string;
  readonly groupId: string;
  readonly instId: string;
} {
  const nodes = Object.values(doc.nodes);
  const body1 = nodes.find((n) => n.kind === 'body');
  const plane1 = nodes.find((n) => n.kind === 'plane' && n.source.kind !== 'base');
  const sketch1 = nodes.find((n) => n.kind === 'sketch');
  const inst = doc.parametricObjects?.[0];
  if (!body1 || !plane1 || !sketch1 || !inst) {
    throw new Error('Expected body, construction plane, sketch, and parametric object');
  }
  return {
    body1Id: body1.id,
    plane1Id: plane1.id,
    sketch1Id: sketch1.id,
    groupId: `param:${inst.id}`,
    instId: inst.id,
  };
}

async function verifyDesktopBodyGizmoAndParametric(
  page: Page,
  ids: ReturnType<typeof findNodeIds>,
  totalCount: number,
  planesBefore: number,
): Promise<void> {
  const { body1Id, plane1Id, sketch1Id, groupId, instId } = ids;
  const canvas = page.getByTestId('world-view-canvas');

  // 1. Selecting standard body & opening Move gizmo, then hiding suspends/removes gizmo.
  await page.getByTestId(`outliner-name-${body1Id}`).click();
  await page.getByTestId('rail-move').click();
  await expect(page.getByTestId('move-panel')).toBeVisible();
  await expect(page.getByTestId('move-gizmo-layer')).toBeVisible();

  await openOutliner(page);
  await expect(page.getByTestId('move-gizmo-layer')).toBeVisible();
  await page.getByTestId(`outliner-vis-${body1Id}`).click();
  await expect(page.getByTestId(`outliner-vis-${body1Id}`)).toHaveAttribute(
    'data-visible',
    'false',
  );
  await expect(canvas).toHaveAttribute('data-solid-count', String(totalCount - 1));
  await expect(canvas).toHaveAttribute('data-selected-count', '0');
  await expect(page.getByTestId('move-gizmo-layer')).toHaveCount(0);

  // Restore standard body.
  await page.getByTestId(`outliner-vis-${body1Id}`).click();
  await expect(canvas).toHaveAttribute('data-solid-count', String(totalCount));

  // 2. Click isolation + parametric parent hide without hiding Component 1.
  await page.getByTestId(`outliner-name-${body1Id}`).click();
  await expect(page.getByTestId(`outliner-row-${body1Id}`)).toHaveAttribute(
    'data-selected',
    'true',
  );
  await page.getByTestId(`outliner-vis-${groupId}`).click();
  await expect(page.getByTestId(`outliner-row-${groupId}`)).toHaveAttribute(
    'data-collapsed',
    'true',
  );
  await expect(page.getByTestId(`outliner-vis-${groupId}`)).toHaveAttribute(
    'data-visible',
    'false',
  );
  await expect(page.getByTestId(`outliner-row-${body1Id}`)).toHaveAttribute(
    'data-selected',
    'true',
  );
  await expect(canvas).toHaveAttribute('data-solid-count', '1');
  await saveShot(page, 'app-02-after-hide-desktop.png');

  // Restore parametric parent & toggle a single child slot independently.
  await page.getByTestId(`outliner-vis-${groupId}`).click();
  await expect(canvas).toHaveAttribute('data-solid-count', String(totalCount));
  await page.getByTestId(`outliner-toggle-${groupId}`).click();
  const firstChildVis = page.locator(`[data-testid^="outliner-vis-param-body:${instId}:"]`).first();
  await expect(firstChildVis).toBeVisible();
  await firstChildVis.click();
  await expect(firstChildVis).toHaveAttribute('data-visible', 'false');
  await expect(canvas).toHaveAttribute('data-solid-count', String(totalCount - 1));

  // 3. Hide construction plane & toggle consumed sketch visibility in Part mode (verifies ghost lines toggle too).
  await page.getByTestId(`outliner-vis-${plane1Id}`).click();
  await expect(canvas).toHaveAttribute('data-preview-planes', String(planesBefore - 1));
  const sketchVis = page.getByTestId(`outliner-vis-${sketch1Id}`);
  const ghostBefore = Number(await canvas.getAttribute('data-ghost-lines'));
  if ((await sketchVis.getAttribute('data-visible')) === 'false') {
    await sketchVis.click();
    await expect(sketchVis).toHaveAttribute('data-visible', 'true');
    expect(Number(await canvas.getAttribute('data-ghost-lines'))).toBeGreaterThan(ghostBefore);
  }
  await sketchVis.click();
  await expect(sketchVis).toHaveAttribute('data-visible', 'false');
  await expect(canvas).toHaveAttribute('data-ghost-lines', String(ghostBefore));

  await page.getByTestId('outliner-filter-hidden').click();
  await expect(page.getByTestId(`outliner-row-${plane1Id}`)).toBeVisible();
  await expect(page.getByTestId(`outliner-row-${sketch1Id}`)).toBeVisible();
  await expect(page.getByTestId('outliner-row-__images_folder__')).toHaveCount(0);
  await saveShot(page, 'app-03-hidden-filter-desktop.png');

  await page.getByTestId('outliner-show-all').click();
  await expect(page.getByTestId('outliner-show-all')).toBeDisabled();
  await expect(canvas).toHaveAttribute('data-solid-count', String(totalCount));
  await page.getByTestId('outliner-filter-all').click();
  await expect(page.getByTestId(`outliner-vis-${plane1Id}`)).toHaveAttribute(
    'data-visible',
    'true',
  );
  await expect(page.getByTestId(`outliner-vis-${sketch1Id}`)).toHaveAttribute(
    'data-visible',
    'true',
  );
  const planesAfter = Number(await canvas.getAttribute('data-preview-planes'));
  expect(planesAfter).toBeGreaterThanOrEqual(planesBefore);
}

test.describe('Outliner hide and show', () => {
  test('desktop: hides and shows standard body, parametric parent/child, plane, sketch, suspends gizmo, Hidden filter & Show all', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(180_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await createStandardBody(page, driver);
    await createConstructionPlaneAndEnclosure(page, harness);
    await openOutliner(page);

    const canvas = page.getByTestId('world-view-canvas');
    const totalCount = Number(await canvas.getAttribute('data-solid-count'));
    const planesBefore = Number(await canvas.getAttribute('data-preview-planes'));
    expect(totalCount).toBeGreaterThanOrEqual(6);
    expect(planesBefore).toBeGreaterThanOrEqual(1);
    await saveShot(page, 'app-01-before-hide-desktop.png');

    const ids = findNodeIds(await harness.readDocument());
    await verifyDesktopBodyGizmoAndParametric(page, ids, totalCount, planesBefore);
  });

  test('inner-screen: >=44px eye target hides collapsed parametric object and Show all restores it', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(180_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);

    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await page.getByTestId('param-addon-def-parametric-enclosure').click();
    await page.getByTestId('param-addon-configure').click();
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);

    await expect
      .poll(
        async () => {
          const model = (await harness.readHarnessState()).model;
          return model?.status === 'ok' && model.shapes.length >= 5 ? model.shapes.length : 0;
        },
        { timeout: 120_000 },
      )
      .toBeGreaterThanOrEqual(5);

    const inst = (await harness.readDocument()).parametricObjects?.[0];
    if (!inst) throw new Error('Expected Parametric Enclosure instance');
    const groupId = `param:${inst.id}`;

    await openOutliner(page);
    const panel = page.getByTestId('outliner-panel');
    const visBtn = page.getByTestId(`outliner-vis-${groupId}`);
    const panelBox = await panel.boundingBox();
    const visBox = await visBtn.boundingBox();
    if (!panelBox || !visBox) throw new Error('Missing inner-screen outliner bounding boxes');
    expect(panelBox.x).toBeGreaterThanOrEqual(380);
    expect(visBox.width).toBeGreaterThanOrEqual(43.5);
    expect(visBox.height).toBeGreaterThanOrEqual(43.5);

    await visBtn.tap();
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '0');
    await expect(visBtn).toHaveAttribute('data-visible', 'false');
    await expect(page.getByTestId(`outliner-row-${groupId}`)).toHaveAttribute(
      'data-collapsed',
      'true',
    );
    await saveShot(page, 'app-04-hide-inner.png');

    await page.getByTestId('outliner-show-all').tap();
    await expect
      .poll(async () =>
        Number(await page.getByTestId('world-view-canvas').getAttribute('data-solid-count')),
      )
      .toBeGreaterThanOrEqual(5);
    await expect(visBtn).toHaveAttribute('data-visible', 'true');
  });
});
