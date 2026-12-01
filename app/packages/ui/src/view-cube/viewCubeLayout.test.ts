import { describe, expect, it } from 'vitest';
import { TOP_CLEAR_Y } from '../shell/layout';
import {
  CARD_SIZE,
  CUBE_DRAG_THRESHOLD_PX,
  CUBE_ORIGIN_IN_CARD,
  CUBE_SCENE_PX,
  VIEW_CUBE_CORNER,
  VIEW_CUBE_FAN_SLOTS,
  clampCardPosition,
  exceedsCubeDragThreshold,
  getViewCubeLayout,
} from './viewCubeLayout';

const INNER = { width: 752, height: 835 };
const COVER = { width: 360, height: 787 };
const DESKTOP = { width: 1280, height: 720 };
const DESKTOP_TARGET = { width: 2560, height: 1600 };

function inside(pos: { x: number; y: number }, vp: { width: number; height: number }): boolean {
  return (
    pos.x >= 0 &&
    pos.y >= 0 &&
    pos.x + CARD_SIZE.width <= vp.width &&
    pos.y + CARD_SIZE.height <= vp.height
  );
}

describe('view cube drag threshold', () => {
  it('is 4 px', () => {
    expect(CUBE_DRAG_THRESHOLD_PX).toBe(4);
    expect(exceedsCubeDragThreshold({ x: 0, y: 0 }, { x: 3, y: 0 })).toBe(false);
    expect(exceedsCubeDragThreshold({ x: 0, y: 0 }, { x: 2, y: 2 })).toBe(false);
    expect(exceedsCubeDragThreshold({ x: 0, y: 0 }, { x: 4, y: 0 })).toBe(true);
    expect(exceedsCubeDragThreshold({ x: 10, y: 10 }, { x: 13, y: 13 })).toBe(true);
  });
});

describe('view cube card placement', () => {
  it('defaults below the status pill and fully inside the window on inner, cover, and desktop', () => {
    for (const vp of [INNER, COVER, DESKTOP, DESKTOP_TARGET]) {
      const { cubeX, cubeY } = getViewCubeLayout(vp);
      expect(cubeY).toBeGreaterThanOrEqual(TOP_CLEAR_Y);
      expect(inside({ x: cubeX, y: cubeY }, vp)).toBe(true);
    }
    // Inner screen: right of the fold crease, left of the right rail and pull tab.
    const inner = getViewCubeLayout(INNER);
    expect(inner.cubeX).toBeGreaterThan(376);
    expect(inner.cubeX + CARD_SIZE.width).toBeLessThanOrEqual(752 - 10 - 68 - 16);
    expect(CUBE_SCENE_PX).toBe(84);
  });

  it('defaults to VIEW_CUBE_CORNER (bottom-right) and supports all four corner options', () => {
    expect(VIEW_CUBE_CORNER).toBe('bottom-right');
    const br = getViewCubeLayout(INNER);
    expect(br.cubeY).toBeGreaterThan(INNER.height / 2);
    expect(br.cubeY + CARD_SIZE.height).toBeLessThanOrEqual(INNER.height - 56);
    for (const corner of ['bottom-right', 'top-right', 'bottom-left', 'top-left'] as const) {
      const laid = getViewCubeLayout(DESKTOP, corner);
      expect(inside({ x: laid.cubeX, y: laid.cubeY }, DESKTOP)).toBe(true);
    }
    expect(getViewCubeLayout(DESKTOP, 'top-left').cubeX).toBeLessThan(
      getViewCubeLayout(DESKTOP, 'top-right').cubeX,
    );
  });

  it('places all 6 fan buttons inside the card without overlapping each other or the cube', () => {
    expect(VIEW_CUBE_FAN_SLOTS.map((s) => s.id)).toEqual([
      'look-at',
      'home',
      'fit',
      'zoom-in',
      'iso',
      'roll-right',
    ]);
    for (const slot of VIEW_CUBE_FAN_SLOTS) {
      expect(slot.x).toBeGreaterThanOrEqual(0);
      expect(slot.y).toBeGreaterThanOrEqual(0);
      expect(slot.x + slot.sizePx).toBeLessThanOrEqual(CARD_SIZE.width);
      expect(slot.y + slot.sizePx).toBeLessThanOrEqual(CARD_SIZE.height);
    }
    for (let i = 0; i < VIEW_CUBE_FAN_SLOTS.length; i += 1) {
      const a = VIEW_CUBE_FAN_SLOTS[i];
      if (!a) throw new Error('missing slot');
      const acx = a.x + a.sizePx / 2;
      const acy = a.y + a.sizePx / 2;
      for (let j = i + 1; j < VIEW_CUBE_FAN_SLOTS.length; j += 1) {
        const b = VIEW_CUBE_FAN_SLOTS[j];
        if (!b) throw new Error('missing slot');
        const bcx = b.x + b.sizePx / 2;
        const bcy = b.y + b.sizePx / 2;
        expect(Math.hypot(acx - bcx, acy - bcy)).toBeGreaterThanOrEqual((a.sizePx + b.sizePx) / 2);
      }
      // Keep clear of the visible inner isometric cube face core (inset 8 px from scene box).
      const cubeCoreLeft = CUBE_ORIGIN_IN_CARD.x + 8;
      const cubeCoreTop = CUBE_ORIGIN_IN_CARD.y + 8;
      const cubeCoreRight = CUBE_ORIGIN_IN_CARD.x + CUBE_SCENE_PX - 8;
      const cubeCoreBottom = CUBE_ORIGIN_IN_CARD.y + CUBE_SCENE_PX - 8;
      const closestX = Math.max(cubeCoreLeft, Math.min(acx, cubeCoreRight));
      const closestY = Math.max(cubeCoreTop, Math.min(acy, cubeCoreBottom));
      expect(Math.hypot(acx - closestX, acy - closestY)).toBeGreaterThanOrEqual(a.sizePx / 2 - 4);
    }
  });

  it('clamps an off-screen position back inside the window', () => {
    for (const vp of [INNER, COVER, DESKTOP, { width: 1024, height: 640 }, DESKTOP_TARGET]) {
      expect(inside(clampCardPosition({ x: 5000, y: 5000 }, vp), vp)).toBe(true);
      expect(inside(clampCardPosition({ x: -300, y: -300 }, vp), vp)).toBe(true);
      expect(clampCardPosition({ x: -300, y: -300 }, vp).y).toBeGreaterThanOrEqual(TOP_CLEAR_Y);
      expect(inside(clampCardPosition({ x: Number.NaN, y: Number.NaN }, vp), vp)).toBe(true);
    }
  });

  it('keeps the card clear of the left thumb rail when there is room', () => {
    for (const vp of [INNER, COVER, DESKTOP]) {
      expect(clampCardPosition({ x: 0, y: 300 }, vp).x).toBeGreaterThanOrEqual(10 + 68);
    }
    const tiny = { width: CARD_SIZE.width, height: 600 };
    expect(clampCardPosition({ x: 50, y: 300 }, tiny).x).toBe(0);
  });

  it('leaves an in-range position alone', () => {
    expect(clampCardPosition({ x: 200, y: 300 }, INNER)).toEqual({ x: 200, y: 300 });
  });
});
