import { describe, expect, it } from 'vitest';
import {
  BOTTOM_TABS_HEIGHT,
  DESKTOP_MIN_WIDTH,
  FOLD_CREASE_MARGIN,
  FOLD_CREASE_X,
  INNER_SCREEN_HEIGHT,
  INNER_SCREEN_WIDTH,
  NUMPAD_WIDTH,
  POPUP_LEFT,
  POPUP_WIDTH,
  RAIL_EDGE_INSET,
  TOP_CLEAR_Y,
  clampContextMenuPosition,
  clampPopupPosition,
  computeCoarseContextMenuPosition,
  computeCoarseMenuLeft,
  computeShellScale,
  computeTooltipPosition,
  getBlockedMovePromptRect,
  getDefaultLayoutRegions,
  getFoldCreaseX,
  getFoldCreaseZone,
  getInnerSelectionBarBounds,
  intersectsFoldCrease,
} from './layout';
import { CARD_SIZE, getViewCubeLayout } from '../view-cube/viewCubeLayout';

describe('main UI v2 layout helpers', () => {
  it('computes inner-screen fold-safe regions, desktop clamping/scale, tooltip placement, and popup clamping', () => {
    const regions = getDefaultLayoutRegions({
      width: INNER_SCREEN_WIDTH,
      height: INNER_SCREEN_HEIGHT,
    });

    expect(regions.leftRail.x).toBe(RAIL_EDGE_INSET);
    expect(regions.rightRail.x + regions.rightRail.width).toBe(
      INNER_SCREEN_WIDTH - RAIL_EDGE_INSET,
    );
    expect(regions.bottomTabs).toEqual({
      x: RAIL_EDGE_INSET,
      y: INNER_SCREEN_HEIGHT - BOTTOM_TABS_HEIGHT - 8,
      width: INNER_SCREEN_WIDTH - RAIL_EDGE_INSET * 2,
      height: BOTTOM_TABS_HEIGHT,
    });
    expect(regions.popup.x).toBe(POPUP_LEFT);
    expect(regions.popup.width).toBe(POPUP_WIDTH);
    expect(regions.snapMenu.x).toBeGreaterThan(FOLD_CREASE_X);
    expect(regions.popup.y).toBeGreaterThanOrEqual(TOP_CLEAR_Y + 8);
    expect(regions.numberPad.x).toBeGreaterThan(FOLD_CREASE_X);
    expect(regions.numberPad.width).toBe(NUMPAD_WIDTH);
    expect(regions.numberPad.x + regions.numberPad.width).toBeLessThan(regions.rightRail.x);

    for (const region of [
      regions.leftRail,
      regions.rightRail,
      regions.popup,
      regions.snapMenu,
      regions.numberPad,
    ]) {
      expect(intersectsFoldCrease(region, FOLD_CREASE_X)).toBe(false);
    }

    for (const vp of [
      { width: 1280, height: 720 },
      { width: 1024, height: 640 },
    ]) {
      const desktopRegions = getDefaultLayoutRegions(vp);
      expect(desktopRegions.leftRail.y).toBe(12);
      expect(desktopRegions.rightRail.y + desktopRegions.rightRail.height).toBeLessThan(
        desktopRegions.bottomTabs.y,
      );
      expect(desktopRegions.popup.y).toBeGreaterThanOrEqual(TOP_CLEAR_Y + 4);
      expect(desktopRegions.snapMenu.x + desktopRegions.snapMenu.width).toBeLessThanOrEqual(
        desktopRegions.rightRail.x,
      );
    }

    const clampedCrease = clampPopupPosition(
      { x: 250, y: 300 },
      { width: 212, height: 300 },
      { width: INNER_SCREEN_WIDTH, height: INNER_SCREEN_HEIGHT },
    );
    expect(intersectsFoldCrease({ ...clampedCrease, width: 212, height: 300 }, FOLD_CREASE_X)).toBe(
      false,
    );

    const clampedTopLeft = clampPopupPosition(
      { x: 0, y: 0 },
      { width: 212, height: 300 },
      { width: INNER_SCREEN_WIDTH, height: INNER_SCREEN_HEIGHT },
    );
    expect(clampedTopLeft.x).toBeGreaterThanOrEqual(POPUP_LEFT);
    expect(clampedTopLeft.y).toBeGreaterThanOrEqual(TOP_CLEAR_Y + 4);

    const scaleCases = [
      { vp: { width: 752, height: 835 }, expectedScale: 1 },
      { vp: { width: 1024, height: 640 }, expectedScale: 1 },
      { vp: { width: 1280, height: 720 }, expectedScale: 1 },
      { vp: { width: 1920, height: 1080 }, expectedScale: 1.13 },
      { vp: { width: 2560, height: 1600 }, expectedScale: 1.5 },
    ];
    for (const { vp, expectedScale } of scaleCases) {
      expect(computeShellScale(vp)).toBe(expectedScale);
      const scaledRegions = getDefaultLayoutRegions(vp);
      expect(scaledRegions.leftRail.width).toBeGreaterThan(0);
      expect(scaledRegions.numberPad.x + scaledRegions.numberPad.width).toBeLessThan(
        scaledRegions.rightRail.x,
      );
    }

    const tooltipCases = [
      {
        anchor: { x: 8, y: 120, width: 66, height: 46 },
        expectedPlacement: 'right',
      },
      {
        anchor: { x: 1206, y: 200, width: 66, height: 46 },
        expectedPlacement: 'left',
      },
      {
        anchor: { x: 200, y: 680, width: 90, height: 30 },
        expectedPlacement: 'top',
      },
    ];
    const vp1280 = { width: 1280, height: 720 };
    for (const { anchor, expectedPlacement } of tooltipCases) {
      const pos = computeTooltipPosition(anchor, { width: 140, height: 28 }, vp1280);
      expect(pos.placement).toBe(expectedPlacement);
      expect(pos.x).toBeGreaterThanOrEqual(8);
      expect(pos.y).toBeGreaterThanOrEqual(8);
      expect(pos.x + 140).toBeLessThanOrEqual(vp1280.width - 8);
      expect(pos.y + 28).toBeLessThanOrEqual(vp1280.height - 8);
    }
    const menuPos = clampContextMenuPosition(
      { x: 1260, y: 700 },
      { width: 196, height: 152 },
      vp1280,
    );
    expect(menuPos.x).toBeLessThanOrEqual(vp1280.width - 196 - 8);
    expect(menuPos.y).toBeLessThanOrEqual(vp1280.height - 152 - 8);

    const innerVp = { width: INNER_SCREEN_WIDTH, height: INNER_SCREEN_HEIGHT };
    const innerPrompt = getBlockedMovePromptRect(innerVp);
    expect(intersectsFoldCrease(innerPrompt, FOLD_CREASE_X)).toBe(false);
    for (const vp of [
      innerVp,
      { width: 1024, height: 640 },
      { width: 1280, height: 720 },
      { width: 2560, height: 1600 },
    ]) {
      const promptRect = getBlockedMovePromptRect(vp);
      const r = getDefaultLayoutRegions(vp);
      const vc = getViewCubeLayout(vp);
      expect(promptRect.x).toBeGreaterThanOrEqual(r.leftRail.x + r.leftRail.width);
      expect(promptRect.x + promptRect.width).toBeLessThanOrEqual(vc.cubeX);
      expect(promptRect.y + promptRect.height).toBeLessThanOrEqual(r.bottomTabs.y);
      expect(vc.cubeX + CARD_SIZE.width).toBeGreaterThan(promptRect.x + promptRect.width);
    }
  });

  it('computes viewport-aware fold crease zones, margin checks, popup crease snapping, and selection bar bounds', () => {
    expect(FOLD_CREASE_X).toBe(376);
    expect(FOLD_CREASE_MARGIN).toBe(8);
    expect(DESKTOP_MIN_WIDTH).toBe(1000);

    expect(getFoldCreaseX({ width: INNER_SCREEN_WIDTH, height: INNER_SCREEN_HEIGHT })).toBe(376);
    expect(getFoldCreaseX({ width: 900, height: 800 })).toBe(450);
    expect(getFoldCreaseX({ width: 999, height: 800 })).toBe(499.5);
    expect(getFoldCreaseX({ width: 1000, height: 720 })).toBeNull();
    expect(getFoldCreaseX({ width: 1280, height: 720 })).toBeNull();

    expect(getFoldCreaseZone({ width: INNER_SCREEN_WIDTH, height: INNER_SCREEN_HEIGHT })).toEqual({
      x: 376,
      margin: 8,
      left: 368,
      right: 384,
    });
    expect(getFoldCreaseZone({ width: 1280, height: 720 })).toBeNull();

    // Margin-aware crease intersection checks
    expect(intersectsFoldCrease({ x: 370, y: 0, width: 12, height: 40 }, null, 8)).toBe(false);
    expect(intersectsFoldCrease({ x: 369, y: 0, width: 5, height: 40 }, 376, 8)).toBe(true);
    expect(intersectsFoldCrease({ x: 380, y: 0, width: 10, height: 40 }, 376, 8)).toBe(true);
    expect(intersectsFoldCrease({ x: 384, y: 0, width: 40, height: 40 }, 376, 8)).toBe(false);
    expect(intersectsFoldCrease({ x: 320, y: 0, width: 48, height: 40 }, 376, 8)).toBe(false);

    // Popup clamping avoids crease ± 8 px on inner viewports (< 1000 px), not on desktop (>= 1000 px)
    const clamped752 = clampPopupPosition(
      { x: 260, y: 200 },
      { width: 212, height: 240 },
      { width: 752, height: 835 },
    );
    expect(
      intersectsFoldCrease({ ...clamped752, width: 212, height: 240 }, 376, FOLD_CREASE_MARGIN),
    ).toBe(false);

    const clamped900 = clampPopupPosition(
      { x: 320, y: 200 },
      { width: 212, height: 240 },
      { width: 900, height: 800 },
    );
    expect(
      intersectsFoldCrease({ ...clamped900, width: 212, height: 240 }, 450, FOLD_CREASE_MARGIN),
    ).toBe(false);

    const desktopPopup = clampPopupPosition(
      { x: 500, y: 200 },
      { width: 248, height: 240 },
      { width: 1280, height: 720 },
    );
    expect(desktopPopup).toEqual({ x: 500, y: 200 });

    // Selection bar bounds: right half, top 52, 8 px left of right rail, never left of crease + 8 px
    expect(getInnerSelectionBarBounds({ width: 1280, height: 720 })).toBeNull();
    expect(
      getInnerSelectionBarBounds({ width: INNER_SCREEN_WIDTH, height: INNER_SCREEN_HEIGHT }),
    ).toEqual({
      top: 52,
      right: 666,
      minLeft: 384,
      maxWidth: 282,
    });
    expect(getInnerSelectionBarBounds({ width: 900, height: 800 })).toEqual({
      top: 52,
      right: 814,
      minLeft: 458,
      maxWidth: 356,
    });
  });

  it('places coarse-pointer context menus above/below, centered, fold-safe, and rail-safe', () => {
    const innerVp = { width: INNER_SCREEN_WIDTH, height: INNER_SCREEN_HEIGHT };
    const size = { width: 196, height: 280 };

    // Left half: centered, bottom edge 56 px above press point, clear of left rail and crease.
    const left = computeCoarseContextMenuPosition({ x: 236, y: 520 }, size, innerVp);
    expect(left.placement).toBe('above');
    expect(left.x).toBe(138);
    expect(left.y).toBe(520 - 56 - 280);
    expect(left.x + size.width).toBeLessThanOrEqual(FOLD_CREASE_X - 8);
    expect(left.x).toBeGreaterThanOrEqual(86);

    // Near crease on left half clamps 8 px left of crease.
    const nearCreaseLeft = computeCoarseContextMenuPosition({ x: 360, y: 500 }, size, innerVp);
    expect(nearCreaseLeft.x + size.width).toBe(FOLD_CREASE_X - 8);

    // Near left rail clamps 8 px right of left rail (78 + 8 = 86).
    const nearLeftRail = computeCoarseContextMenuPosition({ x: 90, y: 500 }, size, innerVp);
    expect(nearLeftRail.x).toBe(86);

    // Right half: clear of crease (376 + 8 = 384) and right rail (752 - 78 - 8 = 666).
    const nearCreaseRight = computeCoarseContextMenuPosition({ x: 400, y: 500 }, size, innerVp);
    expect(nearCreaseRight.x).toBe(FOLD_CREASE_X + 8);
    const nearRightRail = computeCoarseContextMenuPosition({ x: 650, y: 500 }, size, innerVp);
    expect(nearRightRail.x + size.width).toBe(INNER_SCREEN_WIDTH - 78 - 8);

    // The glyph hold menu uses the same left edge: a 212 px menu on a glyph at x 456 starts at 384.
    expect(computeCoarseMenuLeft(456, 212, INNER_SCREEN_WIDTH)).toBe(FOLD_CREASE_X + 8);
    expect(computeCoarseMenuLeft(300, 212, INNER_SCREEN_WIDTH) + 212).toBe(FOLD_CREASE_X - 8);

    // Exact above boundary (56 + 280 + 8 = 344).
    expect(computeCoarseContextMenuPosition({ x: 236, y: 344 }, size, innerVp).placement).toBe(
      'above',
    );
    const flipped = computeCoarseContextMenuPosition({ x: 236, y: 343 }, size, innerVp);
    expect(flipped.placement).toBe('below');
    expect(flipped.y).toBe(343 + 56);

    // Near bottom when flipped below clamps inside window.
    const tightY = computeCoarseContextMenuPosition(
      { x: 236, y: 200 },
      { width: 196, height: 600 },
      innerVp,
    );
    expect(tightY.placement).toBe('below');
    expect(tightY.y + 600).toBeLessThanOrEqual(innerVp.height - 8);

    // Narrow non-752 viewport uses half width as fold crease.
    const narrow = computeCoarseContextMenuPosition({ x: 420, y: 500 }, size, {
      width: 900,
      height: 800,
    });
    expect(narrow.x + size.width).toBeLessThanOrEqual(450 - 8);

    // >= 1000 px wide has no fold crease constraint.
    const wide = computeCoarseContextMenuPosition({ x: 640, y: 500 }, size, {
      width: 1280,
      height: 720,
    });
    expect(wide.x).toBe(640 - 98);
    expect(wide.placement).toBe('above');
  });
});
