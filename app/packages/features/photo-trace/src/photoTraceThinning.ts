import type { Point2 } from '../../photo-calibration/src/index';

/** Converts RGBA pixels to luminance `[0..255]` with contrast adjustment (`-50..+80%`). */
export function rgbaToContrastGray(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  contrastPct: number,
): Uint8Array {
  const n = width * height;
  const out = new Uint8Array(n);
  const clamped = Math.max(-80, Math.min(90, contrastPct));
  const factor = (100 + clamped) / Math.max(10, 100 - clamped);
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    const alpha = (rgba[o + 3] ?? 255) / 255;
    const lum =
      0.299 * (rgba[o] ?? 255) + 0.587 * (rgba[o + 1] ?? 255) + 0.114 * (rgba[o + 2] ?? 255);
    const composited = lum * alpha + 255 * (1 - alpha);
    const contrasted = (composited - 128) * factor + 128;
    out[i] = Math.max(0, Math.min(255, Math.round(contrasted)));
  }
  return out;
}

/** Builds a 0/1 foreground mask (`1` = dark foreground unless `invert`), clearing tiny specks. */
export function buildForegroundMask(
  gray: Uint8Array,
  width: number,
  height: number,
  thresholdPct: number,
  invert: boolean,
  minComponentPx: number,
): Uint8Array {
  const cutoff = (Math.max(0, Math.min(100, thresholdPct)) / 100) * 255;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i += 1) {
    const dark = (gray[i] ?? 255) <= cutoff;
    mask[i] = invert ? (dark ? 0 : 1) : dark ? 1 : 0;
  }
  if (minComponentPx > 1) {
    removeSmallComponents(mask, width, height, minComponentPx);
  }
  return mask;
}

function removeSmallComponents(
  mask: Uint8Array,
  width: number,
  height: number,
  minAreaPx: number,
): void {
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  const comp = new Int32Array(width * height);

  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i] !== 1 || visited[i] === 1) continue;
    let qHead = 0;
    let qTail = 0;
    let compLen = 0;
    queue[qTail++] = i;
    visited[i] = 1;
    while (qHead < qTail) {
      const idx = queue[qHead++] ?? 0;
      comp[compLen++] = idx;
      const x = idx % width;
      const y = (idx / width) | 0;
      const neighbors = [
        x > 0 ? idx - 1 : -1,
        x + 1 < width ? idx + 1 : -1,
        y > 0 ? idx - width : -1,
        y + 1 < height ? idx + width : -1,
      ];
      for (const n of neighbors) {
        if (n >= 0 && mask[n] === 1 && visited[n] === 0) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
    }
    if (compLen < minAreaPx) {
      for (let k = 0; k < compLen; k += 1) {
        mask[comp[k] ?? 0] = 0;
      }
    }
  }
}

function zhangSuenStep(buf: Uint8Array, width: number, height: number, step: 0 | 1): number {
  const toClear: number[] = [];
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = y * width + x;
      if (buf[idx] !== 1) continue;
      const p2 = buf[idx - width] ?? 0;
      const p3 = buf[idx - width + 1] ?? 0;
      const p4 = buf[idx + 1] ?? 0;
      const p5 = buf[idx + width + 1] ?? 0;
      const p6 = buf[idx + width] ?? 0;
      const p7 = buf[idx + width - 1] ?? 0;
      const p8 = buf[idx - 1] ?? 0;
      const p9 = buf[idx - width - 1] ?? 0;
      const neighbors = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
      if (neighbors < 2 || neighbors > 6) continue;
      const ring = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
      let transitions = 0;
      for (let k = 0; k < 8; k += 1) {
        if (ring[k] === 0 && ring[k + 1] === 1) transitions += 1;
      }
      if (transitions !== 1) continue;
      const condA = step === 0 ? p2 * p4 * p6 === 0 : p2 * p4 * p8 === 0;
      const condB = step === 0 ? p4 * p6 * p8 === 0 : p2 * p6 * p8 === 0;
      if (condA && condB) toClear.push(idx);
    }
  }
  for (const idx of toClear) buf[idx] = 0;
  return toClear.length;
}

/** Zhang-Suen morphological thinning returning a 1-pixel skeleton mask. */
export function thinBinaryMask(mask: Uint8Array, width: number, height: number): Uint8Array {
  const buf = new Uint8Array(mask);
  for (let iter = 0; iter < 120; iter += 1) {
    const c1 = zhangSuenStep(buf, width, height, 0);
    const c2 = zhangSuenStep(buf, width, height, 1);
    if (c1 + c2 === 0) break;
  }
  return buf;
}

const DIRS_8: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

function countNeighbors8(
  skel: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
): number {
  let count = 0;
  for (const [dx, dy] of DIRS_8) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < width && ny < height && skel[ny * width + nx] === 1) {
      count += 1;
    }
  }
  return count;
}

function traceSkeletonWalk(
  skel: Uint8Array,
  visited: Uint8Array,
  width: number,
  height: number,
  startX: number,
  startY: number,
): { readonly pts: Point2[]; readonly closed: boolean } {
  const pts: Point2[] = [{ x: startX + 0.5, y: startY + 0.5 }];
  let cx = startX;
  let cy = startY;
  visited[cy * width + cx] = 1;
  let closed = false;

  for (let guard = 0; guard < 10_000; guard += 1) {
    let nextX = -1;
    let nextY = -1;
    for (const [dx, dy] of DIRS_8) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (skel[nIdx] === 1 && visited[nIdx] === 0) {
        nextX = nx;
        nextY = ny;
        break;
      }
    }
    if (nextX < 0) {
      if (pts.length >= 4 && Math.hypot(cx - startX, cy - startY) <= 1.5) {
        closed = true;
      }
      break;
    }
    visited[nextY * width + nextX] = 1;
    pts.push({ x: nextX + 0.5, y: nextY + 0.5 });
    cx = nextX;
    cy = nextY;
  }
  return { pts, closed };
}

/** Traces 8-connected centerline polylines from a thinned skeleton mask. */
export function extractCenterlinePolylines(
  skel: Uint8Array,
  width: number,
  height: number,
): { readonly pts: Point2[]; readonly closed: boolean }[] {
  const visited = new Uint8Array(width * height);
  const out: { readonly pts: Point2[]; readonly closed: boolean }[] = [];

  for (let pass = 0; pass < 2; pass += 1) {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = y * width + x;
        if (skel[idx] !== 1 || visited[idx] === 1) continue;
        if (pass === 0 && countNeighbors8(skel, width, height, x, y) !== 1) continue;
        const walked = traceSkeletonWalk(skel, visited, width, height, x, y);
        if (walked.pts.length >= 2) out.push(walked);
      }
    }
  }
  return out;
}
