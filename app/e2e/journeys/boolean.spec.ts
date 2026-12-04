import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import { createHarnessClient, createInputDriver, type InputDriver } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

function bodyNodeIds(doc: ProjectDocument): readonly string[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  return comp.childIds.filter((id) => doc.nodes[id]?.kind === 'body');
}

function booleanFeatures(doc: ProjectDocument) {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  return comp.features.filter((f) => f.kind === 'boolean');
}

async function drawAndExtrudeRect(
  page: Page,
  driver: InputDriver,
  p1: { readonly dx: number; readonly dy: number },
  p2: { readonly dx: number; readonly dy: number },
  createNewBody: boolean,
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap(p1);
  await driver.tap(p2);
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.rect').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  if (createNewBody) {
    await page.getByTestId('extrude-op-new').click();
  }
  await page.getByTestId('extrude-apply').click();
  // Owner decision 2026-12-04: the panel stays open after apply and Select is the tool.
  await expect(page.getByTestId('extrude-panel')).toHaveAttribute('data-applied', 'true');
  await page.getByTestId('extrude-cancel').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

async function addSecondSketch(page: Page): Promise<void> {
  await page.getByTestId('bottom-tab-add').click();
  await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
  await page.getByTestId('new-sketch-plane-xy').click();
  await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
}

test.describe('solid boolean tool journey', () => {
  test('combines two overlapping extruded solids via B shortcut, picks tool, checks timeline row, and undoes', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse Boolean journey');
    test.setTimeout(600_000);
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      // 1. Extrude two overlapping rectangular solids so Boolean becomes enabled.
      await drawAndExtrudeRect(page, driver, { dx: 0, dy: 0 }, { dx: 120, dy: -80 }, false);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
        timeout: 60_000,
      });
      await expect(page.getByTestId('rail-part-boolean')).toBeDisabled();

      await addSecondSketch(page);
      await drawAndExtrudeRect(page, driver, { dx: 60, dy: 0 }, { dx: 180, dy: -80 }, true);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
        timeout: 60_000,
      });
      await expect(page.getByTestId('rail-part-boolean')).toBeEnabled();

      // 2. Open Outliner, press B for Boolean, pick Target and Tool bodies, apply with OK.
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      const [body1Id, body2Id] = bodyNodeIds(await harness.readDocument());
      expect(body1Id).toBeDefined();
      expect(body2Id).toBeDefined();

      await page.keyboard.press('b');
      await expect(page.getByTestId('boolean-panel')).toBeVisible();
      await expect(page.getByTestId('boolean-apply')).toBeDisabled();

      await page.getByTestId(`outliner-name-${body1Id ?? ''}`).click();
      await expect(page.getByTestId('boolean-target-chip')).toBeVisible();
      await page.getByTestId(`outliner-name-${body2Id ?? ''}`).click();
      await expect(page.getByTestId('boolean-apply')).toBeEnabled();
      await page.getByTestId('boolean-apply').click();
      await expect(page.getByTestId('boolean-panel')).toHaveCount(0);

      // 3. Verify 1 combined solid and Boolean 1 row in Features timeline, then Undo back to 2 bodies.
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
        timeout: 60_000,
      });
      const afterApply = await harness.readDocument();
      const bools = booleanFeatures(afterApply);
      expect(bools).toHaveLength(1);
      expect(bools[0]?.name).toBe('Boolean 1');
      const boolId = bools[0]?.id ?? '';

      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId(`timeline-item-${boolId}`)).toBeVisible();

      await page.keyboard.press('Control+z');
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
        timeout: 60_000,
      });
      expect(booleanFeatures(await harness.readDocument())).toHaveLength(0);
    } finally {
      await driver.dispose();
    }
  });
});
