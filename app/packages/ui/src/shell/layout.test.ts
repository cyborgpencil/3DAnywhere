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
  getBlockedMovePromptRect,
  getDefaultLayoutRegions,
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
});
