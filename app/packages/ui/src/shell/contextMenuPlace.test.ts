import { describe, expect, it } from 'vitest';
import {
  clearContextMenuOfSliders,
  placeCanvasContextMenu,
  railSliderRects,
} from './contextMenuPlace';

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

describe('context menu slider clearance', () => {
  const desktop = { width: 1280, height: 720 };
  const menu = { width: 196, height: 248 };

  it('matches the desktop slider boxes at 1280×720', () => {
    expect(railSliderRects(desktop)).toEqual([
      { x: 88, y: 356, width: 32, height: 180 },
      { x: 1160, y: 356, width: 32, height: 180 },
    ]);
  });

  it('moves a menu that covers the size slider to the side, still on screen', () => {
    const pos = clearContextMenuOfSliders({ x: 100, y: 428 }, menu, desktop);
    const placed = { ...pos, ...menu };
    for (const slider of railSliderRects(desktop)) {
      expect(overlaps(placed, slider)).toBe(false);
    }
    expect(pos.x).toBeGreaterThanOrEqual(8);
    expect(pos.y).toBeGreaterThanOrEqual(8);
    expect(pos.x + menu.width).toBeLessThanOrEqual(desktop.width - 8);
    expect(pos.y + menu.height).toBeLessThanOrEqual(desktop.height - 8);
  });

  it('moves a menu clamped against the right edge off the strength slider', () => {
    const pos = placeCanvasContextMenu(false, { x: 1100, y: 500 }, menu, 248, desktop);
    const placed = { ...pos, width: 196, height: 248 };
    for (const slider of railSliderRects(desktop)) {
      expect(overlaps(placed, slider)).toBe(false);
    }
    expect(pos.x + 196).toBeLessThanOrEqual(desktop.width - 8);
  });

  it('leaves a menu in the middle of the canvas where it is', () => {
    const pos = placeCanvasContextMenu(false, { x: 640, y: 200 }, menu, 152, desktop);
    expect(pos).toEqual({ x: 640, y: 200 });
  });

  it('keeps a coarse menu off the inner-screen slider and the fold', () => {
    const inner = { width: 752, height: 835 };
    const size = { width: 196, height: 280 };
    const pos = placeCanvasContextMenu(true, { x: 90, y: 500 }, size, 280, inner);
    const placed = { ...pos, ...size };
    for (const slider of railSliderRects(inner)) {
      expect(overlaps(placed, slider)).toBe(false);
    }
    expect(pos.x + size.width).toBeLessThanOrEqual(376 - 8);
  });
});
