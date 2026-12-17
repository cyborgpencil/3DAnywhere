import { applyHomography, invertHomography, solveHomography } from './homography';
import { markerCellMatrix } from './markers';
import type { GrayImage, Point2 } from './types';
import { at, mulberry32 } from './util';

/** A marker to draw: `corners` are the image positions of the marker's own top-left, top-right, bottom-right, bottom-left outer corners. */
export type RasterMarker = {
  readonly id: number;
  readonly corners: readonly [Point2, Point2, Point2, Point2];
};

/** Options for {@link renderMarkers}. */
export type RasterOpts = {
  readonly width: number;
  readonly height: number;
  /** Background gray level (default 200). */
  readonly background?: number;
  readonly markers: readonly RasterMarker[];
  /** Gaussian noise sigma in gray levels (default 0). */
  readonly noiseSigma?: number;
  /** Diagonal lighting gradient strength: brightness runs from `1 - g/2` to `1 + g/2` (default 0). */
  readonly gradient?: number;
  readonly seed?: number;
  /** Sub-samples per pixel axis for anti-aliased edges (default 3). */
  readonly supersample?: number;
};

const BLACK = 30;
const WHITE = 235;
const UNIT_CELLS: readonly Point2[] = [
  { x: 0, y: 0 },
  { x: 6, y: 0 },
  { x: 6, y: 6 },
  { x: 0, y: 6 },
];

function drawMarker(
  data: Float64Array,
  width: number,
  height: number,
  marker: RasterMarker,
  n: number,
): void {
  const h = solveHomography(UNIT_CELLS, marker.corners);
  const inv = h === null ? null : invertHomography(h);
  if (inv === null) {
    return;
  }
  const cells = markerCellMatrix(marker.id);
  const xs = marker.corners.map((p) => p.x);
  const ys = marker.corners.map((p) => p.y);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 1);
  const x1 = Math.min(width - 1, Math.ceil(Math.max(...xs)) + 1);
  const y0 = Math.max(0, Math.floor(Math.min(...ys)) - 1);
  const y1 = Math.min(height - 1, Math.ceil(Math.max(...ys)) + 1);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const base = at(data, y * width + x);
      let sum = 0;
      for (let j = 0; j < n; j += 1) {
        for (let i = 0; i < n; i += 1) {
          const c = applyHomography(inv, { x: x + (i + 0.5) / n, y: y + (j + 0.5) / n });
          if (c.x >= 0 && c.x < 6 && c.y >= 0 && c.y < 6) {
            sum += cells[Math.floor(c.y)]?.[Math.floor(c.x)] === true ? BLACK : WHITE;
          } else {
            sum += base;
          }
        }
      }
      data[y * width + x] = sum / (n * n);
    }
  }
}

/** Test helper: rasterises ArUco-style markers (any pose/perspective) onto a gray background with optional lighting gradient and noise. */
export function renderMarkers(opts: RasterOpts): GrayImage {
  const { width, height } = opts;
  const data = new Float64Array(width * height).fill(opts.background ?? 200);
  for (const m of opts.markers) {
    drawMarker(data, width, height, m, opts.supersample ?? 3);
  }
  const rnd = mulberry32(opts.seed ?? 1);
  const g = opts.gradient ?? 0;
  const sigma = opts.noiseSigma ?? 0;
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let v = at(data, y * width + x) * (1 - g / 2 + (g * (x / width + y / height)) / 2);
      if (sigma > 0) {
        const u1 = Math.max(1e-12, rnd());
        v += sigma * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * rnd());
      }
      out[y * width + x] = Math.max(0, Math.min(255, Math.round(v)));
    }
  }
  return { width, height, data: out };
}

/** Test helper: image corners of a marker whose unit-cell square (0..6) is mapped through `map`, in the marker's own TL, TR, BR, BL order. */
export function cornersThrough(map: (p: Point2) => Point2): [Point2, Point2, Point2, Point2] {
  return [map({ x: 0, y: 0 }), map({ x: 6, y: 0 }), map({ x: 6, y: 6 }), map({ x: 0, y: 6 })];
}
