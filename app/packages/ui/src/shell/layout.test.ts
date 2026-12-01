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
  clampPopupPosition,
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
      expect(regions.popup.y).toBeGreaterThanOrEqual(TOP_CLEAR_Y + 8);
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
});
