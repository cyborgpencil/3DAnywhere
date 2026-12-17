import { describe, expect, it } from 'vitest';
import { extractPhotoTraceContours } from './photoTraceContours';
import { DEFAULT_PHOTO_TRACE_PARAMS, type PhotoTraceImage } from './photoTraceTypes';

function makeBracketImage(pxPerMm: number, widthMm: number, heightMm: number): PhotoTraceImage {
  const width = Math.round(widthMm * pxPerMm);
  const height = Math.round(heightMm * pxPerMm);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const yMm = (y + 0.5) / pxPerMm;
    for (let x = 0; x < width; x += 1) {
      const xMm = (x + 0.5) / pxPerMm;
      const inRect = xMm >= 20 && xMm <= 120 && yMm >= 20 && yMm <= 70; // 100 x 50 mm
      const inHole = Math.hypot(xMm - 70, yMm - 45) <= 10; // 20 mm diameter hole
      const v = inRect && !inHole ? 40 : 230;
      const o = (y * width + x) * 4;
      data[o] = v;
      data[o + 1] = v;
      data[o + 2] = v;
      data[o + 3] = 255;
    }
  }
  return { width, height, data, label: 'rectified.png' };
}

describe('photoTraceContours', () => {
  it('separates outside, inside, and all contours with accurate 1:1 mm dimensions', () => {
    const img = makeBracketImage(4, 140, 90);

    const all = extractPhotoTraceContours(img, 4, 140, 90, {
      ...DEFAULT_PHOTO_TRACE_PARAMS,
      contourMode: 'all',
    });
    expect(all.outsideCount).toBe(1);
    expect(all.insideCount).toBe(1);
    expect(Math.abs(all.spanWidthMm - 100)).toBeLessThan(0.8);
    expect(Math.abs(all.spanHeightMm - 50)).toBeLessThan(0.8);

    const outsideOnly = extractPhotoTraceContours(img, 4, 140, 90, {
      ...DEFAULT_PHOTO_TRACE_PARAMS,
      contourMode: 'outside',
    });
    expect(outsideOnly.outsideCount).toBe(1);
    expect(outsideOnly.insideCount).toBe(0);

    const insideOnly = extractPhotoTraceContours(img, 4, 140, 90, {
      ...DEFAULT_PHOTO_TRACE_PARAMS,
      contourMode: 'inside',
    });
    expect(insideOnly.outsideCount).toBe(0);
    expect(insideOnly.insideCount).toBe(1);
    expect(Math.abs(insideOnly.spanWidthMm - 20)).toBeLessThan(0.8);
    expect(Math.abs(insideOnly.spanHeightMm - 20)).toBeLessThan(0.8);
  });

  it('extracts centerline skeleton paths and respects invert mode', () => {
    const pxPerMm = 3;
    const widthMm = 120;
    const heightMm = 40;
    const width = widthMm * pxPerMm;
    const height = heightMm * pxPerMm;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      const yMm = (y + 0.5) / pxPerMm;
      for (let x = 0; x < width; x += 1) {
        const xMm = (x + 0.5) / pxPerMm;
        const onBar = xMm >= 10 && xMm <= 110 && yMm >= 17 && yMm <= 23;
        const v = onBar ? 235 : 30; // light bar on dark background -> requires invert: true
        const o = (y * width + x) * 4;
        data[o] = v;
        data[o + 1] = v;
        data[o + 2] = v;
        data[o + 3] = 255;
      }
    }
    const img: PhotoTraceImage = { width, height, data, label: 'bar.png' };
    const center = extractPhotoTraceContours(img, pxPerMm, widthMm, heightMm, {
      ...DEFAULT_PHOTO_TRACE_PARAMS,
      invert: true,
      contourMode: 'centerline',
    });
    expect(center.centerlineCount).toBeGreaterThanOrEqual(1);
    expect(center.spanWidthMm).toBeGreaterThan(85);
  });
});
