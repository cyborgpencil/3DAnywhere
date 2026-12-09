import type { TracePointPx, TracePolylinePx } from './traceTypes';

/** Converts RGBA pixels to luminance [0..255] composited onto a light background for alpha. */
export function rgbaToGrayscale(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8Array {
  const n = width * height;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    const alpha = (rgba[o + 3] ?? 255) / 255;
    const lum =
      0.299 * (rgba[o] ?? 255) + 0.587 * (rgba[o + 1] ?? 255) + 0.114 * (rgba[o + 2] ?? 255);
    out[i] = Math.round(lum * alpha + 255 * (1 - alpha));
  }
  return out;
}

function buildGaussianKernel(sigma: number): Float32Array {
  const radius = Math.max(1, Math.min(8, Math.ceil(sigma * 2.2)));
  const kernel = new Float32Array(radius * 2 + 1);
  const denom = 2 * sigma * sigma;
  let sum = 0;
  for (let i = -radius; i <= radius; i += 1) {
    const v = Math.exp(-(i * i) / denom);
    kernel[i + radius] = v;
    sum += v;
  }
  for (let i = 0; i < kernel.length; i += 1) {
    kernel[i] = (kernel[i] ?? 0) / sum;
  }
  return kernel;
}

/** Separable Gaussian blur on grayscale pixels. */
export function applyGaussianBlur(
  gray: Uint8Array,
  width: number,
  height: number,
  sigmaPx: number,
): Uint8Array {
  if (sigmaPx <= 0.15) return gray;
  const kernel = buildGaussianKernel(sigmaPx);
  const radius = (kernel.length - 1) >> 1;
  const tmp = new Float32Array(width * height);
  const out = new Uint8Array(width * height);

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let k = -radius; k <= radius; k += 1) {
        const sx = Math.max(0, Math.min(width - 1, x + k));
        acc += (gray[row + sx] ?? 0) * (kernel[k + radius] ?? 0);
      }
      tmp[row + x] = acc;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let k = -radius; k <= radius; k += 1) {
        const sy = Math.max(0, Math.min(height - 1, y + k));
        acc += (tmp[sy * width + x] ?? 0) * (kernel[k + radius] ?? 0);
      }
      out[y * width + x] = Math.max(0, Math.min(255, Math.round(acc)));
    }
  }
  return out;
}

/** Thresholds masked grayscale pixels into a 0/1 foreground mask (dark pixels = 1 unless inverted). */
export function thresholdMask(
  gray: Uint8Array,
  roiMask: Uint8Array,
  width: number,
  height: number,
  thresholdPct: number,
  invert: boolean,
): Uint8Array {
  const cutoff = (Math.max(0, Math.min(100, thresholdPct)) / 100) * 255;
  const out = new Uint8Array(width * height);
  for (let i = 0; i < out.length; i += 1) {
    if (roiMask[i] === 0) continue;
    const isDark = (gray[i] ?? 255) <= cutoff;
    out[i] = invert ? (isDark ? 0 : 1) : isDark ? 1 : 0;
  }
  return out;
}

/** Sobel gradient magnitude edge mask for Edge mode (`Part photo` preset). */
export function computeSobelEdgeMask(
  gray: Uint8Array,
  roiMask: Uint8Array,
  width: number,
  height: number,
  thresholdPct: number,
  invert: boolean,
): Uint8Array {
  const out = new Uint8Array(width * height);
  const cutoff = Math.max(12, ((100 - Math.max(1, Math.min(99, thresholdPct))) / 100) * 320);
  const gAt = (idx: number): number => gray[idx] ?? 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = y * width + x;
      if (roiMask[idx] === 0) continue;
      const tl = gAt((y - 1) * width + x - 1);
      const tc = gAt((y - 1) * width + x);
      const tr = gAt((y - 1) * width + x + 1);
      const ml = gAt(y * width + x - 1);
      const mr = gAt(y * width + x + 1);
      const bl = gAt((y + 1) * width + x - 1);
      const bc = gAt((y + 1) * width + x);
      const br = gAt((y + 1) * width + x + 1);
      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.hypot(gx, gy);
      const isEdge = mag >= cutoff;
      out[idx] = invert ? (isEdge ? 0 : 1) : isEdge ? 1 : 0;
    }
  }
  return out;
}

type ComponentScan = {
  readonly count: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly sumX: number;
  readonly sumY: number;
};

function scanComponent(
  cleaned: Uint8Array,
  visited: Uint8Array,
  queue: Int32Array,
  width: number,
  height: number,
  start: number,
): ComponentScan {
  let head = 0;
  let tail = 0;
  queue[tail++] = start;
  visited[start] = 1;
  let sumX = 0;
  let sumY = 0;
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  while (head < tail) {
    const p = queue[head++];
    if (p === undefined) continue;
    const px = p % width;
    const py = (p - px) / width;
    sumX += px;
    sumY += py;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
    for (let dy = -1; dy <= 1; dy += 1) {
      const ny = py + dy;
      if (ny < 0 || ny >= height) continue;
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const nx = px + dx;
        if (nx < 0 || nx >= width) continue;
        const np = ny * width + nx;
        if (cleaned[np] === 1 && visited[np] === 0) {
          visited[np] = 1;
          queue[tail++] = np;
        }
      }
    }
  }
  return { count: tail, minX, maxX, minY, maxY, sumX, sumY };
}

/** Drops connected foreground specks smaller than `minAreaPx` and optionally small text-like glyphs. */
export function filterSpecks(
  binary: Uint8Array,
  width: number,
  height: number,
  minAreaPx: number,
  skipText: boolean,
): { readonly cleaned: Uint8Array; readonly skippedSpecks: readonly TracePointPx[] } {
  const cleaned = new Uint8Array(binary);
  const visited = new Uint8Array(width * height);
  const skippedSpecks: TracePointPx[] = [];
  const queue = new Int32Array(width * height);

  for (let start = 0; start < cleaned.length; start += 1) {
    if (cleaned[start] === 0 || visited[start] === 1) continue;
    const comp = scanComponent(cleaned, visited, queue, width, height, start);
    const bw = comp.maxX - comp.minX + 1;
    const bh = comp.maxY - comp.minY + 1;
    const isTinySpeck = comp.count < minAreaPx;
    const isTextGlyph = skipText && bw <= 22 && bh <= 22 && comp.count <= 180;
    if (isTinySpeck || isTextGlyph) {
      for (let i = 0; i < comp.count; i += 1) {
        const qIdx = queue[i];
        if (qIdx !== undefined) cleaned[qIdx] = 0;
      }
      if (isTinySpeck) skippedSpecks.push({ x: comp.sumX / comp.count, y: comp.sumY / comp.count });
    }
  }
  return { cleaned, skippedSpecks };
}

function zhangSuenStep(img: Uint8Array, width: number, height: number, step: 1 | 2): boolean {
  const remove: number[] = [];
  const iAt = (idx: number): number => img[idx] ?? 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = y * width + x;
      if (iAt(idx) === 0) continue;
      const p2 = iAt((y - 1) * width + x);
      const p3 = iAt((y - 1) * width + x + 1);
      const p4 = iAt(y * width + x + 1);
      const p5 = iAt((y + 1) * width + x + 1);
      const p6 = iAt((y + 1) * width + x);
      const p7 = iAt((y + 1) * width + x - 1);
      const p8 = iAt(y * width + x - 1);
      const p9 = iAt((y - 1) * width + x - 1);
      const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
      if (b < 2 || b > 6) continue;
      const ring = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
      let a = 0;
      for (let k = 0; k < 8; k += 1) {
        if (ring[k] === 0 && ring[k + 1] === 1) a += 1;
      }
      if (a !== 1) continue;
      const condA = step === 1 ? p2 * p4 * p6 === 0 : p2 * p4 * p8 === 0;
      const condB = step === 1 ? p4 * p6 * p8 === 0 : p2 * p6 * p8 === 0;
      if (condA && condB) remove.push(idx);
    }
  }
  for (const idx of remove) img[idx] = 0;
  return remove.length > 0;
}

/** Runs Zhang-Suen morphological thinning to produce a 1px skeleton. */
export function zhangSuenThin(binary: Uint8Array, width: number, height: number): Uint8Array {
  const skel = new Uint8Array(binary);
  for (let iter = 0; iter < 64; iter += 1) {
    const c1 = zhangSuenStep(skel, width, height, 1);
    const c2 = zhangSuenStep(skel, width, height, 2);
    if (!c1 && !c2) break;
  }
  return skel;
}

const NEIGHBORS_8: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

function skeletonNeighbors(skel: Uint8Array, width: number, height: number, idx: number): number[] {
  const x = idx % width;
  const y = (idx - x) / width;
  const out: number[] = [];
  for (const [dx, dy] of NEIGHBORS_8) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
      const np = ny * width + nx;
      if (skel[np] === 1) out.push(np);
    }
  }
  return out;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${String(a)}:${String(b)}` : `${String(b)}:${String(a)}`;
}

/** Extracts 8-connected open/closed centerlines from a thinned binary skeleton. */
export function extractSkeletonPolylines(
  skel: Uint8Array,
  width: number,
  height: number,
): TracePolylinePx[] {
  const visitedEdges = new Set<string>();
  const polylines: TracePolylinePx[] = [];
  const deg = new Map<number, number[]>();

  for (let i = 0; i < skel.length; i += 1) {
    if (skel[i] === 1) deg.set(i, skeletonNeighbors(skel, width, height, i));
  }

  const walk = (start: number, next: number): void => {
    const pts: TracePointPx[] = [{ x: start % width, y: Math.floor(start / width) }];
    let prev = start;
    let curr = next;
    visitedEdges.add(edgeKey(prev, curr));
    const maxSteps = skel.length + 1;
    for (let step = 0; step < maxSteps; step += 1) {
      pts.push({ x: curr % width, y: Math.floor(curr / width) });
      const nbs = deg.get(curr) ?? [];
      if (nbs.length !== 2 || curr === start) break;
      const cand = nbs[0] === prev ? nbs[1] : nbs[0];
      if (cand === undefined) break;
      const ek = edgeKey(curr, cand);
      if (visitedEdges.has(ek)) break;
      visitedEdges.add(ek);
      prev = curr;
      curr = cand;
    }
    if (pts.length >= 2) {
      polylines.push({ closed: curr === start && pts.length >= 4, points: pts });
    }
  };

  for (const [node, nbs] of deg.entries()) {
    if (nbs.length === 2) continue;
    for (const nb of nbs) {
      if (!visitedEdges.has(edgeKey(node, nb))) walk(node, nb);
    }
  }
  for (const [node, nbs] of deg.entries()) {
    for (const nb of nbs) {
      if (!visitedEdges.has(edgeKey(node, nb))) walk(node, nb);
    }
  }
  return polylines;
}
