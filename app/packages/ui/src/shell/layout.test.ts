import { describe, expect, it } from 'vitest';
import {
  BOTTOM_TABS_HEIGHT,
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
  computeShellScale,
  computeTooltipPosition,
  getDefaultLayoutRegions,
  intersectsFoldCrease,
} from './layout';

describe('main UI v2 layout helpers', () => {
  it('places all default regions on 752x835 off the x=376 fold crease and inset from edges', () => {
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
    expect(regions.popup.y).toBeGreaterThanOrEqual(TOP_CLEAR_Y + 8);
    expect(regions.numberPad.x).toBeGreaterThan(FOLD_CREASE_X);
    expect(regions.numberPad.width).toBe(NUMPAD_WIDTH);
    expect(regions.numberPad.x + regions.numberPad.width).toBeLessThan(regions.rightRail.x);

    const nonSpanningRegions = [
      regions.leftRail,
      regions.rightRail,
      regions.popup,
      regions.snapMenu,
      regions.numberPad,
    ];
    for (const region of nonSpanningRegions) {
      expect(intersectsFoldCrease(region, FOLD_CREASE_X)).toBe(false);
    }
  });

  it('clamps rails and popups inside shorter 1280x720 and 1024x640 desktop viewports without clipping', () => {
    for (const vp of [
      { width: 1280, height: 720 },
      { width: 1024, height: 640 },
    ]) {
      const regions = getDefaultLayoutRegions(vp);
      expect(regions.leftRail.y).toBe(12);
      expect(regions.rightRail.y + regions.rightRail.height).toBeLessThan(regions.bottomTabs.y);
      expect(regions.popup.y).toBeGreaterThanOrEqual(TOP_CLEAR_Y + 4);
    }
  });

  it('keeps dragged popups inside viewport bounds and off the fold crease on inner screen', () => {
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
  });

  it.each([
    { vp: { width: 752, height: 835 }, expectedScale: 1 },
    { vp: { width: 1024, height: 640 }, expectedScale: 1 },
    { vp: { width: 1280, height: 720 }, expectedScale: 1 },
    { vp: { width: 1920, height: 1080 }, expectedScale: 1.13 },
    { vp: { width: 2560, height: 1600 }, expectedScale: 1.5 },
  ])('computes shell scale $expectedScale for $vp.width x $vp.height', ({ vp, expectedScale }) => {
    expect(computeShellScale(vp)).toBe(expectedScale);
    const regions = getDefaultLayoutRegions(vp);
    expect(regions.leftRail.width).toBeGreaterThan(0);
    expect(regions.numberPad.x + regions.numberPad.width).toBeLessThan(regions.rightRail.x);
  });

  it.each([
    {
      name: 'left rail',
      anchor: { x: 8, y: 120, width: 66, height: 46 },
      expectedPlacement: 'right',
    },
    {
      name: 'right rail',
      anchor: { x: 1206, y: 200, width: 66, height: 46 },
      expectedPlacement: 'left',
    },
    {
      name: 'bottom tabs',
      anchor: { x: 200, y: 680, width: 90, height: 30 },
      expectedPlacement: 'top',
    },
  ])(
    'places tooltips cleanly for $name and clamps context menu inside window',
    ({ anchor, expectedPlacement }) => {
      const vp = { width: 1280, height: 720 };
      const pos = computeTooltipPosition(anchor, { width: 140, height: 28 }, vp);
      expect(pos.placement).toBe(expectedPlacement);
      expect(pos.x).toBeGreaterThanOrEqual(8);
      expect(pos.y).toBeGreaterThanOrEqual(8);
      expect(pos.x + 140).toBeLessThanOrEqual(vp.width - 8);
      expect(pos.y + 28).toBeLessThanOrEqual(vp.height - 8);

      const menuPos = clampContextMenuPosition(
        { x: 1260, y: 700 },
        { width: 196, height: 152 },
        vp,
      );
      expect(menuPos.x).toBeLessThanOrEqual(vp.width - 196 - 8);
      expect(menuPos.y).toBeLessThanOrEqual(vp.height - 152 - 8);
    },
  );
});
