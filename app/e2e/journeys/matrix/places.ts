// Shared steps for the tool x place matrix journeys (e2e/journeys/matrix/).
import { expect, type Page } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import type { HarnessClient, InputDriver } from '../../drivers';

export type MatrixCtx = {
  readonly page: Page;
  readonly driver: InputDriver;
  readonly harness: HarnessClient;
};

export const KERNEL_WAIT_MS = 480_000;

export async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

/** Counts the user's own (not reference) entities in the active sketch, by kind. */
export function ownEntityCounts(doc: ProjectDocument): Record<string, number> {
  const sketch = doc.nodes[doc.activeSketchId ?? ''];
  const counts: Record<string, number> = {};
  if (sketch?.kind !== 'sketch') return counts;
  for (const e of Object.values(sketch.entities)) {
    if ((e as { reference?: boolean }).reference === true) continue;
    counts[e.kind] = (counts[e.kind] ?? 0) + 1;
  }
  return counts;
}

/** Applies Extrude and waits for the panel to close. */
export async function applyExtrudeAndClose(page: Page): Promise<void> {
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

export async function solidCount(page: Page): Promise<string | null> {
  return page.getByTestId('world-view-canvas').getAttribute('data-solid-count');
}

/** Draws a 120 x 80 px rectangle in the active sketch and extrudes it (Extrude 1). */
export async function makeBox(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -60, dy: 40 });
  await driver.tap({ dx: 60, dy: -40 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await waitForKernel(page);
  await expect(page.getByTestId('extrude-apply')).toBeEnabled();
  await applyExtrudeAndClose(page);
  await expect.poll(() => solidCount(page), { timeout: 60_000 }).toBe('1');
  await expectTopZ(harness, 9.5);
  await expect(page.getByTestId('world-view-canvas')).toBeVisible();
}

/** Waits until the model's highest point reaches minTopZ (the mesh is built). */
export async function expectTopZ(harness: HarnessClient, minTopZ: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const shapes = (await harness.readHarnessState()).model?.shapes ?? [];
        if (shapes.length === 0) return false;
        return Math.max(...shapes.map((s) => s.boundingBoxMm.max.z)) >= minTopZ;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
}

/** Screen point just above the canvas center: the box's top face in the default oblique view. */
export async function topFacePoint(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.getByTestId('world-view-canvas').boundingBox();
  if (!box) throw new Error('world-view-canvas missing boundingBox');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 - 25 };
}

export async function pickTopFace(page: Page): Promise<{ x: number; y: number }> {
  const faceFilter = page.getByTestId('select-filter-face');
  if (await faceFilter.isVisible()) await faceFilter.click();
  const pt = await topFacePoint(page);
  await page.mouse.click(pt.x, pt.y);
  return pt;
}

export type Place = {
  readonly id: string;
  readonly label: string;
  readonly needsKernel: boolean;
  /** Leaves the app in Sketch mode with an active sketch on this place. */
  readonly enter: (page: Page, driver: InputDriver, harness: HarnessClient) => Promise<void>;
};

async function basePlane(page: Page, plane: 'xz' | 'yz'): Promise<void> {
  await page.getByTestId('bottom-tab-add').click();
  await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
  await page.getByTestId(`new-sketch-plane-${plane}`).click();
  await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
}

/** Every place you can sketch. Add a row here and every sketch tool runs on it. */
export const PLACES: readonly Place[] = [
  {
    id: 'xy',
    label: 'XY base plane (Sketch 1)',
    needsKernel: false,
    enter: async () => {},
  },
  { id: 'xz', label: 'XZ base plane', needsKernel: false, enter: (page) => basePlane(page, 'xz') },
  { id: 'yz', label: 'YZ base plane', needsKernel: false, enter: (page) => basePlane(page, 'yz') },
  {
    id: 'added-plane',
    label: 'Offset construction plane (Plane 1)',
    needsKernel: false,
    enter: async (page) => {
      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-add-plane').click();
      await expect(page.getByTestId('add-plane-panel')).toBeVisible();
      await page.getByTestId('add-plane-apply').click();
      await expect(page.getByTestId('add-plane-panel')).toHaveCount(0);
      await page.getByTestId('bottom-tab-add').click();
      const addedBtn = page.locator('[data-testid^="new-sketch-plane-node-"]').first();
      await expect(addedBtn).toBeVisible();
      await addedBtn.click();
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
    },
  },
  {
    id: 'face',
    label: 'top face of a body (Sketch on face)',
    needsKernel: true,
    enter: async (page, driver, harness) => {
      await harness.startKernel();
      await makeBox(page, driver, harness);
      const pt = await pickTopFace(page);
      // Right-click shows the menu row; Escape closes it (same steps as sketch-on-face.spec.ts).
      await page.mouse.click(pt.x, pt.y, { button: 'right' });
      await expect(page.getByTestId('canvas-ctx-sketch-on-face')).toBeEnabled();
      await page.keyboard.press('Escape');
      await page.keyboard.press('s');
      await expect(page.getByTestId('rail-sketch-plane')).toHaveAttribute(
        'data-plane-label',
        /Extrude 1/,
      );
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
    },
  },
];

export function bodyNodeIds(doc: ProjectDocument): readonly string[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  return comp.childIds.filter((id) => doc.nodes[id]?.kind === 'body');
}

/** Clicks across the body until the panel's OK turns on (an edge is picked). */
export async function pickAnEdge(page: Page, applyTestId: string): Promise<void> {
  const box = await page.getByTestId('world-view-canvas').boundingBox();
  if (!box) throw new Error('world-view-canvas missing boundingBox');
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  for (let dy = -160; dy <= 160; dy += 6) {
    for (let dx = -320; dx <= 320; dx += 20) {
      await page.mouse.click(cx + dx, cy + dy);
      if (await page.getByTestId(applyTestId).isEnabled()) return;
    }
  }
  throw new Error(`no edge picked for ${applyTestId}`);
}

async function drawRect(
  c: MatrixCtx,
  p1: { dx: number; dy: number },
  p2: { dx: number; dy: number },
) {
  await c.page.getByTestId('rail-tool-sketch.rect').click();
  await c.driver.tap(p1);
  await c.driver.tap(p2);
  await c.page.getByTestId('tool-popup-apply').click();
}

export async function setupScene(
  c: MatrixCtx,
  kind: 'box' | 'two-boxes' | 'profile',
): Promise<void> {
  const { page } = c;
  if (kind === 'box') {
    await makeBox(page, c.driver, c.harness);
    return;
  }
  if (kind === 'profile') {
    await drawRect(c, { dx: 40, dy: 40 }, { dx: 120, dy: -40 });
    return;
  }
  // Two overlapping boxes, the second as a new body.
  await drawRect(c, { dx: 0, dy: 0 }, { dx: 120, dy: -80 });
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await waitForKernel(page);
  await applyExtrudeAndClose(page);
  await expect.poll(() => solidCount(page), { timeout: 60_000 }).toBe('1');
  await page.getByTestId('bottom-tab-add').click();
  await page.getByTestId('new-sketch-plane-xy').click();
  await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
  await drawRect(c, { dx: 60, dy: 0 }, { dx: 180, dy: -80 });
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await page.getByTestId('extrude-op-new').click();
  await applyExtrudeAndClose(page);
  await expect.poll(() => solidCount(page), { timeout: 60_000 }).toBe('2');
}
