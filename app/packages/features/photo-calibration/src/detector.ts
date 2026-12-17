import { applyHomography, solveHomography } from './homography';
import { decodeMarkerBits } from './markers';
import { extremeQuad, isPlausibleQuad, quadArea, refineQuad } from './quadFit';
import type { PixelSet, Quad } from './quadFit';
import type { DetectedMarker, GrayImage, Point2 } from './types';
import { at } from './util';

const DEFAULT_MIN_SIDE_PX = 24;
const THRESHOLD_BIAS = 7;
const SUBSAMPLES = 5;

/** Marks pixels darker than their local mean (integral-image window) minus a bias: 1 = dark, 0 = not. */
function darkMask(img: GrayImage): Uint8Array {
  const { width: w, height: h, data } = img;
  const win = Math.max(15, Math.round(Math.min(w, h) / 8)) | 1;
  const half = win >> 1;
  const sw = w + 1;
  const integral = new Float64Array(sw * (h + 1));
  for (let y = 0; y < h; y += 1) {
    let row = 0;
    for (let x = 0; x < w; x += 1) {
      row += at(data, y * w + x);
      integral[(y + 1) * sw + x + 1] = at(integral, y * sw + x + 1) + row;
    }
  }
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.max(0, y - half);
    const y1 = Math.min(h, y + half + 1);
    for (let x = 0; x < w; x += 1) {
      const x0 = Math.max(0, x - half);
      const x1 = Math.min(w, x + half + 1);
      const sum =
        at(integral, y1 * sw + x1) -
        at(integral, y0 * sw + x1) -
        at(integral, y1 * sw + x0) +
        at(integral, y0 * sw + x0);
      const mean = sum / ((x1 - x0) * (y1 - y0));
      if (at(data, y * w + x) < mean - THRESHOLD_BIAS) {
        mask[y * w + x] = 1;
      }
    }
  }
  return mask;
}

type Fill = { count: number; minX: number; maxX: number; minY: number; maxY: number };

/** 4-connected flood fill from `seed`; component pixels end up in `queue[0..count)`, mask set to 2. */
function floodFill(mask: Uint8Array, queue: Int32Array, w: number, h: number, seed: number): Fill {
  let head = 0;
  let tail = 0;
  queue[tail++] = seed;
  mask[seed] = 2;
  const f: Fill = { count: 0, minX: w, maxX: 0, minY: h, maxY: 0 };
  const push = (i: number): void => {
    if (mask[i] === 1) {
      mask[i] = 2;
      queue[tail++] = i;
    }
  };
  while (head < tail) {
    const i = at(queue, head++);
    const x = i % w;
    const y = (i - x) / w;
    f.minX = Math.min(f.minX, x);
    f.maxX = Math.max(f.maxX, x);
    f.minY = Math.min(f.minY, y);
    f.maxY = Math.max(f.maxY, y);
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  f.count = tail;
  return f;
}

/** Otsu threshold: values <= result are the dark class. */
function otsu(values: Uint8Array): number {
  const hist = new Float64Array(256);
  for (const v of values) {
    hist[v] = at(hist, v) + 1;
  }
  const total = values.length;
  let sumAll = 0;
  for (let i = 0; i < 256; i += 1) {
    sumAll += i * at(hist, i);
  }
  let wB = 0;
  let sumB = 0;
  let best = 0;
  let bestVar = -1;
  for (let t = 0; t < 256; t += 1) {
    wB += at(hist, t);
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * at(hist, t);
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const v = wB * wF * (mB - mF) ** 2;
    if (v > bestVar) {
      bestVar = v;
      best = t;
    }
  }
  return best;
}

/** Samples the 6x6 cell grid through the quad; returns black-cell flags (true = black) or null if low contrast. */
function sampleCells(img: GrayImage, q: Quad): boolean[][] | null {
  const unit: Point2[] = [
    { x: 0, y: 0 },
    { x: 6, y: 0 },
    { x: 6, y: 6 },
    { x: 0, y: 6 },
  ];
  const h = solveHomography(unit, q);
  if (h === null) {
    return null;
  }
  const n = SUBSAMPLES;
  const samples = new Uint8Array(36 * n * n);
  let k = 0;
  let lo = 255;
  let hi = 0;
  for (let r = 0; r < 6; r += 1) {
    for (let c = 0; c < 6; c += 1) {
      for (let j = 0; j < n; j += 1) {
        for (let i = 0; i < n; i += 1) {
          const p = applyHomography(h, {
            x: c + 0.15 + (0.7 * (i + 0.5)) / n,
            y: r + 0.15 + (0.7 * (j + 0.5)) / n,
          });
          const px = Math.min(img.width - 1, Math.max(0, Math.floor(p.x)));
          const py = Math.min(img.height - 1, Math.max(0, Math.floor(p.y)));
          const v = at(img.data, py * img.width + px);
          samples[k++] = v;
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
      }
    }
  }
  if (hi - lo < 30) {
    return null;
  }
  const thr = otsu(samples);
  const cells: boolean[][] = [];
  for (let r = 0; r < 6; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < 6; c += 1) {
      let dark = 0;
      const base = (r * 6 + c) * n * n;
      for (let i = 0; i < n * n; i += 1) {
        if (at(samples, base + i) <= thr) dark += 1;
      }
      row.push(dark * 2 > n * n);
    }
    cells.push(row);
  }
  return cells;
}

/** Decodes a candidate quad into a marker, with corners rotated so corner 0 is the marker's own top-left. */
function decodeQuad(img: GrayImage, q: Quad): DetectedMarker | null {
  const cells = sampleCells(img, q);
  if (cells === null) {
    return null;
  }
  for (let i = 0; i < 6; i += 1) {
    if (
      cells[0]?.[i] !== true ||
      cells[5]?.[i] !== true ||
      cells[i]?.[0] !== true ||
      cells[i]?.[5] !== true
    ) {
      return null;
    }
  }
  const bits = [1, 2, 3, 4].map((r) => [1, 2, 3, 4].map((c) => cells[r]?.[c] !== true));
  const dec = decodeMarkerBits(bits);
  if (dec === null) {
    return null;
  }
  const at4 = (i: number): Point2 => q[(i + dec.rotation) % 4] ?? { x: 0, y: 0 };
  return { id: dec.id, corners: [at4(0), at4(1), at4(2), at4(3)] };
}

/**
 * Finds ArUco-style `DICT_3DA_4X4` markers in a grayscale photo. Corners are in image pixels (pixel
 * (i, j) covers [i, i+1] x [j, j+1]; y down), clockwise from each marker's own top-left. Sorted by id.
 * Markers cut off by the image border are ignored.
 */
export function detectMarkers(img: GrayImage, opts?: { minSidePx?: number }): DetectedMarker[] {
  const { width: w, height: h } = img;
  if (w < 16 || h < 16 || img.data.length < w * h) {
    return [];
  }
  const minSide = opts?.minSidePx ?? DEFAULT_MIN_SIDE_PX;
  const mask = darkMask(img);
  const queue = new Int32Array(w * h);
  const found: DetectedMarker[] = [];
  for (let seed = 0; seed < w * h; seed += 1) {
    if (mask[seed] !== 1) {
      continue;
    }
    const f = floodFill(mask, queue, w, h, seed);
    const bw = f.maxX - f.minX + 1;
    const bh = f.maxY - f.minY + 1;
    const touches = f.minX === 0 || f.minY === 0 || f.maxX === w - 1 || f.maxY === h - 1;
    if (touches || Math.min(bw, bh) < minSide || f.count < 0.2 * bw * bh) {
      continue;
    }
    const ps: PixelSet = { width: w, mask, queue, count: f.count };
    const rough = extremeQuad(ps);
    if (rough === null || !isPlausibleQuad(rough, minSide)) {
      continue;
    }
    const fill = f.count / quadArea(rough);
    if (fill < 0.4 || fill > 1.15) {
      continue;
    }
    const m = decodeQuad(img, refineQuad(ps, rough, h));
    if (m !== null) {
      found.push(m);
    }
  }
  return found.sort((a, b) => a.id - b.id);
}
