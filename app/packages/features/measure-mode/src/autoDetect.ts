import {
  downscaleGray,
  rgbaToGray,
  type GrayImage,
  type Point2,
} from '../../photo-calibration/src/index';
import { minAreaBox, polygonArea } from './measureShapes';
import type { MeasurePhoto } from './measureTypes';

export type AutoContourResult = {
  readonly points: readonly Point2[];
  readonly pixelArea: number;
  readonly coverageRatio: number;
};

export type AutoRectangleResult = {
  readonly corners: readonly [Point2, Point2, Point2, Point2];
  readonly widthPx: number;
  readonly heightPx: number;
  readonly angleDegrees: number;
  readonly rectangularity: number;
};

const MAX_TRACE_SIDE = 480;
const MAX_CONTOUR_VERTICES = 64;

function otsuThreshold(data: Uint8Array | Uint8ClampedArray): number {
  const hist = new Int32Array(256);
  for (let i = 0; i < data.length; i += 1) {
    const bin = data[i] ?? 0;
    hist[bin] = (hist[bin] ?? 0) + 1;
  }
  const total = data.length;
  let sumAll = 0;
  for (let i = 0; i < 256; i += 1) sumAll += i * (hist[i] ?? 0);
  let sumBg = 0;
  let wBg = 0;
  let bestVar = -1;
  let bestSum = 0;
  let bestCount = 0;
  for (let t = 0; t < 256; t += 1) {
    wBg += hist[t] ?? 0;
    if (wBg === 0) continue;
    const wFg = total - wBg;
    if (wFg === 0) break;
    sumBg += t * (hist[t] ?? 0);
    const mBg = sumBg / wBg;
    const mFg = (sumAll - sumBg) / wFg;
    const between = wBg * wFg * (mBg - mFg) ** 2;
    if (between > bestVar + 1e-6) {
      bestVar = between;
      bestSum = t;
      bestCount = 1;
    } else if (Math.abs(between - bestVar) <= 1e-6) {
      bestSum += t;
      bestCount += 1;
    }
  }
  return bestCount > 0 ? Math.round(bestSum / bestCount) : 128;
}

function borderMedianLuma(img: GrayImage): number {
  const samples: number[] = [];
  const { width: w, height: h, data } = img;
  for (let x = 0; x < w; x += 1) {
    samples.push(data[x] ?? 0, data[(h - 1) * w + x] ?? 0);
  }
  for (let y = 1; y < h - 1; y += 1) {
    samples.push(data[y * w] ?? 0, data[y * w + (w - 1)] ?? 0);
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)] ?? 128;
}

function buildMask(img: GrayImage, seed?: Point2): { mask: Uint8Array; count: number } {
  const threshold = otsuThreshold(img.data);
  const bgMedian = borderMedianLuma(img);
  let darkFg = bgMedian >= threshold;
  if (seed) {
    const sx = Math.max(0, Math.min(img.width - 1, Math.round(seed.x)));
    const sy = Math.max(0, Math.min(img.height - 1, Math.round(seed.y)));
    const seedVal = img.data[sy * img.width + sx] ?? bgMedian;
    if (Math.abs(seedVal - bgMedian) > 12) darkFg = seedVal < bgMedian;
  }
  const n = img.width * img.height;
  const mask = new Uint8Array(n);
  let count = 0;
  for (let i = 0; i < n; i += 1) {
    const v = img.data[i] ?? 0;
    const fg = darkFg ? v <= threshold : v >= threshold;
    if (fg) {
      mask[i] = 1;
      count += 1;
    }
  }
  return { mask, count };
}

type Component = { readonly pixels: Int32Array; readonly touchesAllBorders: boolean };

function extractComponent(
  mask: Uint8Array,
  w: number,
  h: number,
  startIdx: number,
  visited: Uint8Array,
): Component {
  const queue = new Int32Array(mask.length);
  let head = 0;
  let tail = 0;
  queue[tail++] = startIdx;
  visited[startIdx] = 1;
  let touchTop = false;
  let touchBot = false;
  let touchLeft = false;
  let touchRight = false;
  while (head < tail) {
    const idx = queue[head++] as number;
    const x = idx % w;
    const y = (idx - x) / w;
    if (y === 0) touchTop = true;
    if (y === h - 1) touchBot = true;
    if (x === 0) touchLeft = true;
    if (x === w - 1) touchRight = true;
    if (x > 0 && mask[idx - 1] && !visited[idx - 1]) {
      visited[idx - 1] = 1;
      queue[tail++] = idx - 1;
    }
    if (x + 1 < w && mask[idx + 1] && !visited[idx + 1]) {
      visited[idx + 1] = 1;
      queue[tail++] = idx + 1;
    }
    if (y > 0 && mask[idx - w] && !visited[idx - w]) {
      visited[idx - w] = 1;
      queue[tail++] = idx - w;
    }
    if (y + 1 < h && mask[idx + w] && !visited[idx + w]) {
      visited[idx + w] = 1;
      queue[tail++] = idx + w;
    }
  }
  return {
    pixels: queue.subarray(0, tail),
    touchesAllBorders: touchTop && touchBot && touchLeft && touchRight,
  };
}

function findTargetComponent(
  mask: Uint8Array,
  w: number,
  h: number,
  seed?: Point2,
): Int32Array | null {
  const visited = new Uint8Array(mask.length);
  const minArea = Math.max(16, Math.floor(w * h * 0.005));
  if (seed) {
    const sx = Math.max(0, Math.min(w - 1, Math.round(seed.x)));
    const sy = Math.max(0, Math.min(h - 1, Math.round(seed.y)));
    const idx = sy * w + sx;
    if (mask[idx]) {
      const comp = extractComponent(mask, w, h, idx, visited);
      if (comp.pixels.length >= minArea && !comp.touchesAllBorders) return comp.pixels;
    }
  }
  let best: Int32Array | null = null;
  for (let i = 0; i < mask.length; i += 1) {
    if (!mask[i] || visited[i]) continue;
    const comp = extractComponent(mask, w, h, i, visited);
    if (comp.touchesAllBorders || comp.pixels.length < minArea) continue;
    if (!best || comp.pixels.length > best.length) best = comp.pixels;
  }
  return best;
}

const MOX = [0, 1, 1, 1, 0, -1, -1, -1];
const MOY = [-1, -1, 0, 1, 1, 1, 0, -1];

function dirOfDelta(dx: number, dy: number): number {
  for (let d = 0; d < 8; d += 1) {
    if (MOX[d] === dx && MOY[d] === dy) return d;
  }
  return 0;
}

function traceMooreBoundary(compMask: Uint8Array, w: number, h: number): Point2[] {
  let start = -1;
  for (let i = 0; i < compMask.length; i += 1) {
    if (compMask[i]) {
      start = i;
      break;
    }
  }
  if (start < 0) return [];
  const sx = start % w;
  const sy = (start - sx) / w;
  const pts: Point2[] = [{ x: sx + 0.5, y: sy + 0.5 }];
  let cx = sx;
  let cy = sy;
  // Since start is top-most then left-most, (sx - 1, sy) is guaranteed background (dir 6).
  let startDir = 7;
  const maxSteps = w * h * 2;
  for (let step = 0; step < maxSteps; step += 1) {
    let found = false;
    let prevX = cx + (MOX[(startDir + 7) % 8] as number);
    let prevY = cy + (MOY[(startDir + 7) % 8] as number);
    for (let k = 0; k < 8; k += 1) {
      const nd = (startDir + k) % 8;
      const nx = cx + (MOX[nd] as number);
      const ny = cy + (MOY[nd] as number);
      if (nx >= 0 && nx < w && ny >= 0 && ny < h && compMask[ny * w + nx]) {
        if (nx === sx && ny === sy && pts.length > 2) return pts;
        pts.push({ x: nx + 0.5, y: ny + 0.5 });
        startDir = (dirOfDelta(prevX - nx, prevY - ny) + 1) % 8;
        cx = nx;
        cy = ny;
        found = true;
        break;
      }
      prevX = nx;
      prevY = ny;
    }
    if (!found) break;
  }
  return pts;
}

function perpDist(p: Point2, a: Point2, b: Point2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / Math.sqrt(lenSq);
}

function rdpOpen(pts: readonly Point2[], eps: number): Point2[] {
  if (pts.length <= 2) return [...pts];
  const a = pts[0] as Point2;
  const b = pts[pts.length - 1] as Point2;
  let maxD = -1;
  let idx = 0;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const d = perpDist(pts[i] as Point2, a, b);
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD <= eps) return [a, b];
  const left = rdpOpen(pts.slice(0, idx + 1), eps);
  const right = rdpOpen(pts.slice(idx), eps);
  return [...left.slice(0, -1), ...right];
}

function simplifyClosedPolygon(pts: readonly Point2[], maxVerts: number): readonly Point2[] {
  if (pts.length < 3) return pts;
  let eps = 1.5;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const split = Math.floor(pts.length / 2);
    const a = rdpOpen(pts.slice(0, split + 1), eps);
    const b = rdpOpen([...pts.slice(split), pts[0] as Point2], eps);
    const merged = [...a.slice(0, -1), ...b.slice(0, -1)];
    if (merged.length >= 3 && merged.length <= maxVerts) return merged;
    eps *= 1.65;
  }
  const stride = Math.max(1, Math.ceil(pts.length / maxVerts));
  return pts.filter((_, i) => i % stride === 0).slice(0, maxVerts);
}

/** Detects the primary object's closed contour in photo pixels (supports dark-on-light & light-on-dark). */
export function detectAutoContour(photo: MeasurePhoto, seed?: Point2): AutoContourResult | null {
  if (photo.width < 8 || photo.height < 8) return null;
  const fullGray = rgbaToGray(photo);
  const { image: small, scale } = downscaleGray(fullGray, MAX_TRACE_SIDE);
  const scaledSeed = seed ? { x: seed.x * scale, y: seed.y * scale } : undefined;
  const { mask, count } = buildMask(small, scaledSeed);
  if (count === 0 || count === small.width * small.height) return null;
  const comp = findTargetComponent(mask, small.width, small.height, scaledSeed);
  if (!comp) return null;
  const compMask = new Uint8Array(small.width * small.height);
  for (let i = 0; i < comp.length; i += 1) compMask[comp[i] as number] = 1;
  const rawBoundary = traceMooreBoundary(compMask, small.width, small.height);
  const simpleSmall = simplifyClosedPolygon(rawBoundary, MAX_CONTOUR_VERTICES);
  if (simpleSmall.length < 3) return null;
  const inv = 1 / scale;
  const points = simpleSmall.map((p) => ({ x: p.x * inv, y: p.y * inv }));
  const areaPx = polygonArea(points);
  if (!(areaPx >= 16)) return null;
  return {
    points,
    pixelArea: areaPx,
    coverageRatio: comp.length / (small.width * small.height),
  };
}

/** Fits the rotated minimum bounding rectangle around the primary detected object. */
export function detectAutoRectangle(
  photo: MeasurePhoto,
  seed?: Point2,
): AutoRectangleResult | null {
  const contour = detectAutoContour(photo, seed);
  if (!contour) return null;
  const box = minAreaBox(contour.points);
  if (!box || Math.min(box.width, box.height) < 8 || box.area <= 0) return null;
  const rectangularity = contour.pixelArea / box.area;
  if (rectangularity < 0.55) return null;
  const corners = box.corners;
  if (corners.length !== 4) return null;
  return {
    corners: [
      corners[0] as Point2,
      corners[1] as Point2,
      corners[2] as Point2,
      corners[3] as Point2,
    ],
    widthPx: box.width,
    heightPx: box.height,
    angleDegrees: box.angleDegrees,
    rectangularity,
  };
}
