import { describe, expect, it } from 'vitest';
import {
  FOLD_CREASE_X,
  INNER_SCREEN_HEIGHT,
  INNER_SCREEN_WIDTH,
  POPUP_LEFT,
  RAIL_EDGE_INSET,
  TOP_RAIL_HEIGHT,
  clampPopupPosition,
  getDefaultLayoutRegions,
  intersectsFoldCrease,
} from './layout';

describe('inner-screen thumb-rails layout helpers', () => {
  it('places all default regions on 752x835 off the x=376 fold crease and inset from edges', () => {
    const regions = getDefaultLayoutRegions({
      width: INNER_SCREEN_WIDTH,
      height: INNER_SCREEN_HEIGHT,
    });

    expect(regions.topRail).toEqual({ x: 0, y: 0, width: 752, height: TOP_RAIL_HEIGHT });
    expect(regions.leftUpperRail.x).toBe(RAIL_EDGE_INSET);
    expect(regions.leftLowerRail.x).toBe(RAIL_EDGE_INSET);
    expect(regions.rightUpperRail.x + regions.rightUpperRail.width).toBe(
      INNER_SCREEN_WIDTH - RAIL_EDGE_INSET,
    );
    expect(regions.popup.x).toBe(POPUP_LEFT);
    expect(regions.popup.y).toBe(410);
    expect(regions.numberPad.x).toBe(462);

    const nonSpanningRegions = [
      regions.leftUpperRail,
      regions.leftLowerRail,
      regions.rightUpperRail,
      regions.rightLowerRail,
      regions.popup,
      regions.snapMenu,
      regions.numberPad,
    ];
    for (const region of nonSpanningRegions) {
      expect(intersectsFoldCrease(region, FOLD_CREASE_X)).toBe(false);
    }
  });

  it('clamps rails and popups inside shorter 1280x720 desktop viewports without clipping', () => {
    const regions = getDefaultLayoutRegions({ width: 1280, height: 720 });
    expect(regions.leftUpperRail.y).toBeGreaterThanOrEqual(TOP_RAIL_HEIGHT + 12);
    expect(regions.rightLowerRail.y + regions.rightLowerRail.height).toBeLessThan(720);
    expect(regions.popup.y).toBeGreaterThanOrEqual(TOP_RAIL_HEIGHT + 16);
  });

  it('keeps dragged popups inside viewport bounds and off the fold crease on inner screen', () => {
    const clampedCrease = clampPopupPosition(
      { x: 250, y: 300 },
      { width: 212, height: 300 },
      { width: INNER_SCREEN_WIDTH, height: INNER_SCREEN_HEIGHT },
    );
    expect(
      intersectsFoldCrease({ ...clampedCrease, width: 212, height: 300 }, FOLD_CREASE_X),
    ).toBe(false);

    const clampedTopLeft = clampPopupPosition(
      { x: 0, y: 0 },
      { width: 212, height: 300 },
      { width: INNER_SCREEN_WIDTH, height: INNER_SCREEN_HEIGHT },
    );
    expect(clampedTopLeft.x).toBeGreaterThanOrEqual(POPUP_LEFT);
    expect(clampedTopLeft.y).toBeGreaterThanOrEqual(TOP_RAIL_HEIGHT + 8);
  });
});
