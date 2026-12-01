import { describe, expect, it } from 'vitest';
import { TOP_CLEAR_Y } from '../shell/layout';
import {
  CARD_SIZE,
  CUBE_CENTER_IN_CARD,
  CUBE_DRAG_THRESHOLD_PX,
  CUBE_SCENE_PX,
  FAN_BUTTON_SIZE_PX,
  HANDLE_POS,
  RING_BOX_PX,
  SATELLITE_FACES,
  TOUCH_TARGET_PX,
  VIEW_CUBE_CORNER,
  VIEW_CUBE_FAN_SLOTS,
  VIEW_CUBE_POSITION_KEY,
  clampCardPosition,
  exceedsCubeDragThreshold,
  fanButtonPosition,
  getViewCubeLayout,
  loadCardPosition,
  satelliteOffset,
  saveCardPosition,
} from './viewCubeLayout';

const INNER = { width: 752, height: 835 };
const COVER = { width: 360, height: 787 };
const DESKTOP = { width: 1280, height: 720 };

function memoryStorage(initial: Record<string, string> = {}): Pick<
  Storage,
  'getItem' | 'setItem'
> & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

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

describe('satellite ring', () => {
  it('has the six faces, one per 60 degree slot, top first', () => {
    expect(SATELLITE_FACES.map((f) => f.id).sort()).toEqual(
      ['back', 'bottom', 'front', 'left', 'right', 'top'].sort(),
    );
    expect(SATELLITE_FACES[0]?.id).toBe('top');
    expect(satelliteOffset(0).x).toBeCloseTo(0, 5);
    expect(satelliteOffset(0).y).toBeLessThan(0);
  });

  it('keeps 44 px targets apart from each other and clear of the cube', () => {
    for (let i = 0; i < 6; i += 1) {
      const a = satelliteOffset(i);
      const b = satelliteOffset((i + 1) % 6);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(TOUCH_TARGET_PX);
      // Nearest edge of the 44 px box stays outside the cube scene's half-size.
      expect(Math.max(Math.abs(a.x), Math.abs(a.y)) - TOUCH_TARGET_PX / 2).toBeGreaterThanOrEqual(
        CUBE_SCENE_PX / 2 - 1,
      );
      expect(Math.abs(a.x) + TOUCH_TARGET_PX / 2).toBeLessThanOrEqual(RING_BOX_PX / 2);
      expect(Math.abs(a.y) + TOUCH_TARGET_PX / 2).toBeLessThanOrEqual(RING_BOX_PX / 2);
    }
  });
});

describe('view cube card placement', () => {
  it('defaults below the status pill and fully inside the window on inner, cover, and desktop', () => {
    for (const vp of [INNER, COVER, DESKTOP]) {
      const { cubeX, cubeY } = getViewCubeLayout(vp);
      expect(cubeY).toBeGreaterThanOrEqual(TOP_CLEAR_Y);
      expect(inside({ x: cubeX, y: cubeY }, vp)).toBe(true);
    }
    // Inner screen: right of the fold crease, left of the right rail.
    const inner = getViewCubeLayout(INNER);
    expect(inner.cubeX).toBeGreaterThan(376);
    expect(inner.cubeX + CARD_SIZE.width).toBeLessThanOrEqual(752 - 10 - 68);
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

  it('places all 10 fan buttons inside the card without overlapping satellites, handle, or each other', () => {
    expect(VIEW_CUBE_FAN_SLOTS).toHaveLength(10);
    const centers = VIEW_CUBE_FAN_SLOTS.map((slot) => {
      const pos = fanButtonPosition(slot.angleDeg, slot.radiusPx);
      expect(pos.x).toBeGreaterThanOrEqual(0);
      expect(pos.y).toBeGreaterThanOrEqual(0);
      expect(pos.x + FAN_BUTTON_SIZE_PX).toBeLessThanOrEqual(CARD_SIZE.width);
      expect(pos.y + FAN_BUTTON_SIZE_PX).toBeLessThanOrEqual(CARD_SIZE.height);
      return { cx: pos.x + FAN_BUTTON_SIZE_PX / 2, cy: pos.y + FAN_BUTTON_SIZE_PX / 2 };
    });
    for (let i = 0; i < centers.length; i += 1) {
      const a = centers[i];
      if (!a) throw new Error('missing center');
      for (let j = i + 1; j < centers.length; j += 1) {
        const b = centers[j];
        if (!b) throw new Error('missing center');
        expect(Math.hypot(a.cx - b.cx, a.cy - b.cy)).toBeGreaterThanOrEqual(FAN_BUTTON_SIZE_PX);
      }
      for (let s = 0; s < 6; s += 1) {
        const sat = satelliteOffset(s);
        const scx = CUBE_CENTER_IN_CARD.x + sat.x;
        const scy = CUBE_CENTER_IN_CARD.y + sat.y;
        const dist = Math.hypot(a.cx - scx, a.cy - scy);
        expect(dist).toBeGreaterThanOrEqual((FAN_BUTTON_SIZE_PX + TOUCH_TARGET_PX) / 2);
      }
      const hcx = HANDLE_POS.x + TOUCH_TARGET_PX / 2;
      const hcy = HANDLE_POS.y + TOUCH_TARGET_PX / 2;
      expect(Math.hypot(a.cx - hcx, a.cy - hcy)).toBeGreaterThanOrEqual(
        (FAN_BUTTON_SIZE_PX + TOUCH_TARGET_PX) / 2 - 2,
      );
    }
  });

  it('clamps a stale or off-screen position back inside the window', () => {
    for (const vp of [INNER, COVER, DESKTOP]) {
      expect(inside(clampCardPosition({ x: 5000, y: 5000 }, vp), vp)).toBe(true);
      expect(inside(clampCardPosition({ x: -300, y: -300 }, vp), vp)).toBe(true);
      expect(clampCardPosition({ x: -300, y: -300 }, vp).y).toBeGreaterThanOrEqual(TOP_CLEAR_Y);
      expect(inside(clampCardPosition({ x: Number.NaN, y: Number.NaN }, vp), vp)).toBe(true);
    }
    // A spot chosen on the inner screen still fits after folding to the cover screen.
    const onInner = clampCardPosition({ x: 600, y: 600 }, INNER);
    expect(inside(clampCardPosition(onInner, COVER), COVER)).toBe(true);
  });

  it('keeps the handle column clear of the left thumb rail when there is room', () => {
    for (const vp of [INNER, COVER, DESKTOP]) {
      expect(clampCardPosition({ x: 0, y: 300 }, vp).x).toBeGreaterThanOrEqual(10 + 68);
    }
    // Too narrow for that: the card still fits from x = 0.
    const tiny = { width: CARD_SIZE.width, height: 600 };
    expect(clampCardPosition({ x: 50, y: 300 }, tiny).x).toBe(0);
  });

  it('leaves an in-range position alone', () => {
    expect(clampCardPosition({ x: 200, y: 300 }, INNER)).toEqual({ x: 200, y: 300 });
  });
});

describe('view cube card position storage', () => {
  it('round-trips through localStorage under a UI-only key', () => {
    const storage = memoryStorage();
    expect(loadCardPosition(storage)).toBeNull();
    saveCardPosition({ x: 120.4, y: 300.6 }, storage);
    expect(Object.keys(storage.data)).toEqual([VIEW_CUBE_POSITION_KEY]);
    expect(loadCardPosition(storage)).toEqual({ x: 120, y: 301 });
  });

  it('ignores malformed saves and storage errors', () => {
    expect(loadCardPosition(memoryStorage({ [VIEW_CUBE_POSITION_KEY]: 'not json' }))).toBeNull();
    expect(
      loadCardPosition(memoryStorage({ [VIEW_CUBE_POSITION_KEY]: '{"x":"a","y":2}' })),
    ).toBeNull();
    expect(loadCardPosition(memoryStorage({ [VIEW_CUBE_POSITION_KEY]: 'null' }))).toBeNull();
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadCardPosition(throwing)).toBeNull();
    expect(() => {
      saveCardPosition({ x: 1, y: 2 }, throwing);
    }).not.toThrow();
    expect(loadCardPosition(null)).toBeNull();
  });
});
