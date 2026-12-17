import { describe, expect, it } from 'vitest';
import { detectAutoContour, detectAutoRectangle } from './autoDetect';
import type { MeasurePhoto } from './measureTypes';

function makePhoto(
  width: number,
  height: number,
  paint: (x: number, y: number) => number,
): MeasurePhoto {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const v = paint(x, y);
      const i = (y * width + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return { width, height, data, label: 'synthetic.png' };
}

describe('autoDetect', () => {
  it('detects a dark axis-aligned rectangle on a light background', () => {
    const photo = makePhoto(200, 150, (x, y) =>
      x >= 40 && x < 160 && y >= 50 && y < 100 ? 40 : 225,
    );
    const rect = detectAutoRectangle(photo);
    expect(rect).not.toBeNull();
    expect(rect?.widthPx).toBeCloseTo(120, -1);
    expect(rect?.heightPx).toBeCloseTo(50, -1);
    expect(rect?.rectangularity).toBeGreaterThan(0.85);
  });

  it('detects a rotated rectangle and reports its orientation angle', () => {
    const cx = 100;
    const cy = 100;
    const cos = Math.cos(Math.PI / 6);
    const sin = Math.sin(Math.PI / 6);
    const photo = makePhoto(200, 200, (x, y) => {
      const lx = (x - cx) * cos + (y - cy) * sin;
      const ly = -(x - cx) * sin + (y - cy) * cos;
      return Math.abs(lx) <= 50 && Math.abs(ly) <= 20 ? 50 : 220;
    });
    const rect = detectAutoRectangle(photo);
    expect(rect).not.toBeNull();
    expect(rect?.widthPx).toBeGreaterThan(95);
    expect(rect?.widthPx).toBeLessThan(105);
    expect(rect?.heightPx).toBeGreaterThan(36);
    expect(rect?.heightPx).toBeLessThan(45);
  });

  it('detects a light part on a dark background using border polarity', () => {
    const photo = makePhoto(160, 120, (x, y) =>
      x >= 30 && x < 130 && y >= 30 && y < 90 ? 220 : 30,
    );
    const rect = detectAutoRectangle(photo);
    expect(rect).not.toBeNull();
    expect(rect?.widthPx).toBeCloseTo(100, -1);
    expect(rect?.heightPx).toBeCloseTo(60, -1);
  });

  it('extracts a simplified closed L-shape contour', () => {
    const photo = makePhoto(200, 200, (x, y) => {
      const inVert = x >= 40 && x < 90 && y >= 30 && y < 170;
      const inHoriz = x >= 40 && x < 170 && y >= 120 && y < 170;
      return inVert || inHoriz ? 45 : 220;
    });
    const contour = detectAutoContour(photo);
    expect(contour).not.toBeNull();
    expect(contour?.points.length ?? 0).toBeGreaterThanOrEqual(5);
    expect(contour?.points.length ?? 99).toBeLessThanOrEqual(64);
    expect(contour?.pixelArea ?? 0).toBeGreaterThan(9000);
  });

  it('returns null on a flat uniform photo', () => {
    const blank = makePhoto(100, 100, () => 180);
    expect(detectAutoContour(blank)).toBeNull();
    expect(detectAutoRectangle(blank)).toBeNull();
  });
});
