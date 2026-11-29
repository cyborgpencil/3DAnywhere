import { describe, expect, it } from 'vitest';
import { TOP_RAIL_HEIGHT } from '../shell/layout';
import {
  CARD_SIZE,
  CUBE_DRAG_THRESHOLD_PX,
  CUBE_SCENE_PX,
  RING_BOX_PX,
  SATELLITE_FACES,
  TOUCH_TARGET_PX,
  VIEW_CUBE_POSITION_KEY,
  clampCardPosition,
  exceedsCubeDragThreshold,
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
  it('defaults below the top rail and fully inside the window on inner, cover, and desktop', () => {
    for (const vp of [INNER, COVER, DESKTOP]) {
      const { cubeX, cubeY } = getViewCubeLayout(vp);
      expect(cubeY).toBeGreaterThanOrEqual(TOP_RAIL_HEIGHT);
      expect(inside({ x: cubeX, y: cubeY }, vp)).toBe(true);
    }
    // Inner screen: right of the fold crease, left of the right rail.
    const inner = getViewCubeLayout(INNER);
    expect(inner.cubeX).toBeGreaterThan(376);
    expect(inner.cubeX + CARD_SIZE.width).toBeLessThanOrEqual(752 - 12 - 64);
  });

  it('clamps a stale or off-screen position back inside the window', () => {
    for (const vp of [INNER, COVER, DESKTOP]) {
      expect(inside(clampCardPosition({ x: 5000, y: 5000 }, vp), vp)).toBe(true);
      expect(inside(clampCardPosition({ x: -300, y: -300 }, vp), vp)).toBe(true);
      expect(clampCardPosition({ x: -300, y: -300 }, vp).y).toBeGreaterThanOrEqual(TOP_RAIL_HEIGHT);
      expect(inside(clampCardPosition({ x: Number.NaN, y: Number.NaN }, vp), vp)).toBe(true);
    }
    // A spot chosen on the inner screen still fits after folding to the cover screen.
    const onInner = clampCardPosition({ x: 600, y: 600 }, INNER);
    expect(inside(clampCardPosition(onInner, COVER), COVER)).toBe(true);
  });

  it('keeps the handle column clear of the left thumb rail when there is room', () => {
    for (const vp of [INNER, COVER, DESKTOP]) {
      expect(clampCardPosition({ x: 0, y: 300 }, vp).x).toBeGreaterThanOrEqual(12 + 64);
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
