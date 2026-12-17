import { describe, expect, it } from 'vitest';
import { extractPhotoTraceContours } from './photoTraceContours';
import { DEFAULT_PHOTO_TRACE_PARAMS, type PhotoTraceImage } from './photoTraceTypes';

function makeMessyTabletopPhoto(
  pxPerMm: number,
  widthMm: number,
  heightMm: number,
): PhotoTraceImage {
  const width = Math.round(widthMm * pxPerMm);
  const height = Math.round(heightMm * pxPerMm);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const yMm = (y + 0.5) / pxPerMm;
    for (let x = 0; x < width; x += 1) {
      const xMm = (x + 0.5) / pxPerMm;
      // Warm uneven desk gradient background
      const grad = (x / width) * 28 - 14;
      let r = 212 + grad;
      let g = 204 + grad;
      let b = 188 + grad;

      // Cast neutral grey shadow shifted down-right from bracket (no color shift)
      const inShadow = xMm >= 28 && xMm <= 128 && yMm >= 26 && yMm <= 76;
      if (inShadow) {
        r *= 0.68;
        g *= 0.68;
        b *= 0.68;
      }

      // Colored teal/blue machined bracket (100 x 50 mm) with 20 mm hole, no closed border frame
      const inBracket = xMm >= 20 && xMm <= 120 && yMm >= 20 && yMm <= 70;
      const inHole = Math.hypot(xMm - 70, yMm - 45) <= 10;
      if (inBracket && !inHole) {
        r = 34;
        g = 112;
        b = 138;
      }

      const o = (y * width + x) * 4;
      data[o] = Math.max(0, Math.min(255, Math.round(r)));
      data[o + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[o + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[o + 3] = 255;
    }
  }
  return { width, height, data, label: 'messy-tabletop.jpg' };
}

describe('photoTraceForeground AI segmentation', () => {
  it('isolates an unframed bracket with hole while suppressing cast grey shadows and uneven desk lighting', () => {
    const img = makeMessyTabletopPhoto(4, 140, 90);
    const result = extractPhotoTraceContours(img, 4, 140, 90, {
      ...DEFAULT_PHOTO_TRACE_PARAMS,
      aiOutlineEnabled: true,
      shadowCleanup: true,
      curveFitMode: 'cad',
      foregroundSeeds: [
        { xMm: 40, yMm: 45, kind: 'fg' },
        { xMm: 10, yMm: 10, kind: 'bg' },
      ],
    });

    expect(result.aiOutlineUsed).toBe(true);
    expect(result.aiConfidencePct).toBeGreaterThanOrEqual(70);
    expect(result.outsideCount).toBe(1);
    expect(result.insideCount).toBe(1);
    expect(Math.abs(result.spanWidthMm - 100)).toBeLessThan(2.5);
    expect(Math.abs(result.spanHeightMm - 50)).toBeLessThan(2.5);
    expect(result.circleCount).toBe(1);
  });

  it('auto-detects the foreground object even without manual FG/BG seed pins', () => {
    const img = makeMessyTabletopPhoto(3, 140, 90);
    const result = extractPhotoTraceContours(img, 3, 140, 90, {
      ...DEFAULT_PHOTO_TRACE_PARAMS,
      aiOutlineEnabled: true,
      shadowCleanup: true,
      foregroundSeeds: [],
    });

    expect(result.outsideCount).toBe(1);
    expect(result.insideCount).toBe(1);
    expect(result.spanWidthMm).toBeGreaterThan(95);
    expect(result.spanWidthMm).toBeLessThan(105);
  });
});
