import { expect, type Locator, type Page } from '@playwright/test';
import type { HarnessClient, HarnessOverlayAnchor } from './index';

async function expectElementCenterWithin(
  locator: Locator,
  canvasBox: { readonly x: number; readonly y: number },
  expected: { readonly x: number; readonly y: number },
  tolerancePx: number,
  label: string,
): Promise<void> {
  await expect(locator, label).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} boundingBox`).not.toBeNull();
  if (!box) return;
  const cx = box.x + box.width / 2 - canvasBox.x;
  const cy = box.y + box.height / 2 - canvasBox.y;
  const dist = Math.hypot(cx - expected.x, cy - expected.y);
  expect(
    dist,
    `${label} drift (${cx.toFixed(1)}, ${cy.toFixed(1)}) vs (${expected.x.toFixed(1)}, ${expected.y.toFixed(1)})`,
  ).toBeLessThanOrEqual(tolerancePx);
}

async function checkAnchorList(
  page: Page,
  canvasBox: { readonly x: number; readonly y: number },
  anchors: readonly HarnessOverlayAnchor[],
  testIdFor: (anchor: HarnessOverlayAnchor) => string,
  tolerancePx: number,
): Promise<number> {
  let checked = 0;
  for (const anchor of anchors) {
    const loc = page.getByTestId(testIdFor(anchor));
    if (!anchor.visible) {
      await expect(loc, `${testIdFor(anchor)} hidden`).toHaveCount(0);
    } else {
      await expectElementCenterWithin(
        loc,
        canvasBox,
        anchor.expectedCenterPx,
        tolerancePx,
        testIdFor(anchor),
      );
      checked += 1;
    }
  }
  return checked;
}

/** Asserts all active-sketch overlay DOM elements sit within `tolerancePx` CSS px of projected anchors. */
export async function expectOverlaysWithinTolerance(
  page: Page,
  harness: HarnessClient,
  tolerancePx = 3,
): Promise<number> {
  const canvasBox = await page.getByTestId('app-canvas').boundingBox();
  expect(canvasBox).not.toBeNull();
  if (!canvasBox) return 0;
  const snap = await harness.readHarnessState();
  expect(snap.overlays).toBeDefined();
  if (!snap.overlays) return 0;

  let checked = 0;
  checked += await checkAnchorList(
    page,
    canvasBox,
    snap.overlays.constraintIcons,
    (a) => `constraint-icon-${a.id}`,
    tolerancePx,
  );
  checked += await checkAnchorList(
    page,
    canvasBox,
    snap.overlays.staticDimensions,
    (a) => `dim-label-${a.id}`,
    tolerancePx,
  );
  for (const tag of snap.overlays.profileTags) {
    const testId = tag.closed ? `profile-tag-${tag.id}` : 'open-path-tag';
    const loc = page.getByTestId(testId);
    if (!tag.visible) {
      await expect(loc, `${testId} hidden`).toHaveCount(0);
    } else {
      await expectElementCenterWithin(loc, canvasBox, tag.expectedCenterPx, tolerancePx, testId);
      checked += 1;
    }
  }

  const visibleOpenEnds = snap.overlays.openEndBadges.filter((b) => b.visible);
  const openEndLoc = page.getByTestId('open-end-tag');
  await expect(openEndLoc).toHaveCount(visibleOpenEnds.length);
  for (let i = 0; i < visibleOpenEnds.length; i += 1) {
    const badge = visibleOpenEnds[i];
    if (badge) {
      await expectElementCenterWithin(
        openEndLoc.nth(i),
        canvasBox,
        badge.expectedCenterPx,
        tolerancePx,
        `open-end-tag[${String(i)}]`,
      );
      checked += 1;
    }
  }

  const sel = snap.overlays.selectedNode;
  const selLoc = page.getByTestId('selected-node-tag');
  if (!sel || !sel.visible) {
    await expect(selLoc).toHaveCount(0);
  } else {
    await expectElementCenterWithin(
      selLoc,
      canvasBox,
      sel.expectedCenterPx,
      tolerancePx,
      'selected-node-tag',
    );
    checked += 1;
  }

  return checked;
}
