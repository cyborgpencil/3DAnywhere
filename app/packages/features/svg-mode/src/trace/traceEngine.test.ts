import { describe, expect, it } from 'vitest';
import { runTraceImage } from './traceEngine';
import {
  TRACE_PRESET_DEFAULTS,
  applyTracePreset,
  formatTraceSubtitle,
  type TraceImagePlacement,
  type TraceParams,
} from './traceTypes';

function makeBlankCanvas(w: number, h: number, fill = 255): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    rgba[i * 4] = fill;
    rgba[i * 4 + 1] = fill;
    rgba[i * 4 + 2] = fill;
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

function paintRect(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  val = 20,
): void {
  for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y += 1) {
    for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x += 1) {
      const o = (y * w + x) * 4;
      rgba[o] = val;
      rgba[o + 1] = val;
      rgba[o + 2] = val;
    }
  }
}

function paintCircle(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  cx: number,
  cy: number,
  r: number,
  val = 20,
): void {
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (Math.hypot(x - cx, y - cy) <= r) {
        const o = (y * w + x) * 4;
        rgba[o] = val;
        rgba[o + 1] = val;
        rgba[o + 2] = val;
      }
    }
  }
}

const PLACEMENT: TraceImagePlacement = {
  imageId: 'img-1',
  rasterWidth: 100,
  rasterHeight: 100,
  widthMm: 100,
  heightMm: 100,
  centerMm: { x: 0, y: 0 },
  rotationDeg: 0,
};

const FULL_BOUNDARY = [
  { x: -48, y: -48 },
  { x: 48, y: -48 },
  { x: 48, y: 48 },
  { x: -48, y: 48 },
];

describe('traceEngine', () => {
  it('traces Outline contours inside boundary while skipping specks and exclude areas', () => {
    const rgba = makeBlankCanvas(100, 100);
    // Main square inside boundary
    paintRect(rgba, 100, 100, 25, 25, 65, 65);
    // Excluded square inside exclude polygon
    paintRect(rgba, 100, 100, 72, 72, 90, 90);
    // Tiny 2x2 speck
    paintRect(rgba, 100, 100, 12, 12, 13, 13);

    const params: TraceParams = {
      ...TRACE_PRESET_DEFAULTS.logo,
      preset: 'logo',
      putOn: 'same',
      ignoreSpecksPx: 10,
      fitTo: 'lines-arcs',
      autoStraighten: true,
    };
    const res = runTraceImage({
      rgba,
      width: 100,
      height: 100,
      placement: PLACEMENT,
      boundaryMm: FULL_BOUNDARY,
      excludePolysMm: [
        [
          { x: 18, y: -45 },
          { x: 45, y: -45 },
          { x: 45, y: -18 },
          { x: 18, y: -18 },
        ],
      ],
      params,
    });
    expect(res.shapeCount).toBe(1);
    expect(res.skippedSpeckCount).toBeGreaterThanOrEqual(1);
    expect(res.hvCount).toBeGreaterThanOrEqual(4);
    expect(res.primitives.some((p) => p.kind === 'line')).toBe(true);
  });

  it('traces Centerline skeleton strokes and Edge mode on high-contrast shapes', () => {
    const rgba = makeBlankCanvas(100, 100);
    paintRect(rgba, 100, 100, 20, 44, 80, 52);

    const centerRes = runTraceImage({
      rgba,
      width: 100,
      height: 100,
      placement: PLACEMENT,
      boundaryMm: FULL_BOUNDARY,
      excludePolysMm: [],
      params: { ...TRACE_PRESET_DEFAULTS['line-art'], preset: 'line-art', putOn: 'same' },
    });
    expect(centerRes.primitives.length).toBeGreaterThan(0);

    const circleRgba = makeBlankCanvas(100, 100, 240);
    paintCircle(circleRgba, 100, 100, 50, 50, 22, 30);
    const edgeRes = runTraceImage({
      rgba: circleRgba,
      width: 100,
      height: 100,
      placement: PLACEMENT,
      boundaryMm: FULL_BOUNDARY,
      excludePolysMm: [],
      params: {
        ...TRACE_PRESET_DEFAULTS['part-photo'],
        preset: 'part-photo',
        blurPx: 1.0,
        putOn: 'same',
      },
    });
    expect(edgeRes.primitives.length).toBeGreaterThan(0);
  });

  it('applies presets and formats Trace subtitles clearly', () => {
    const next = applyTracePreset(
      { ...TRACE_PRESET_DEFAULTS.logo, preset: 'logo', putOn: 'new' },
      'drawing',
    );
    expect(next.preset).toBe('drawing');
    expect(next.autoStraighten).toBe(true);
    expect(next.skipText).toBe(true);
    expect(next.putOn).toBe('new');
    expect(formatTraceSubtitle(false, 2, null)).toBe('boundary: 2 points so far');
  });
});
