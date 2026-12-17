import { applyHomography, homographyResidualRms, solveHomography } from './homography';
import type { GrayImage, Point2 } from './types';

type Candidate = {
  readonly x: number;
  readonly y: number;
  readonly score: number;
};

/** 5-tap separable Gaussian blur ([1, 4, 6, 4, 1] / 16) to tame sensor noise before derivatives. */
function blurGray(img: GrayImage): Float32Array {
  const { width: w, height: h, data } = img;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const clampX = (x: number): number => Math.max(0, Math.min(w - 1, x));
  const clampY = (y: number): number => Math.max(0, Math.min(h - 1, y));

  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      const s =
        (data[row + clampX(x - 2)] ?? 0) +
        4 * (data[row + clampX(x - 1)] ?? 0) +
        6 * (data[row + x] ?? 0) +
        4 * (data[row + clampX(x + 1)] ?? 0) +
        (data[row + clampX(x + 2)] ?? 0);
      tmp[row + x] = s / 16;
    }
  }
  for (let y = 0; y < h; y += 1) {
    const r0 = clampY(y - 2) * w;
    const r1 = clampY(y - 1) * w;
    const r2 = y * w;
    const r3 = clampY(y + 1) * w;
    const r4 = clampY(y + 2) * w;
    for (let x = 0; x < w; x += 1) {
      out[r2 + x] =
        ((tmp[r0 + x] ?? 0) +
          4 * (tmp[r1 + x] ?? 0) +
          6 * (tmp[r2 + x] ?? 0) +
          4 * (tmp[r3 + x] ?? 0) +
          (tmp[r4 + x] ?? 0)) /
        16;
    }
  }
  return out;
}

const RING_DX = new Int32Array(16);
const RING_DY = new Int32Array(16);
for (let k = 0; k < 16; k += 1) {
  const ang = (k * Math.PI) / 8;
  RING_DX[k] = Math.round(Math.cos(ang) * 5);
  RING_DY[k] = Math.round(Math.sin(ang) * 5);
}

/**
 * ChESS (Checkerboard Extraction by Subtraction and Summation) response at `(cx, cy)`:
 * positive ONLY at true 4-quadrant X-junctions, `<= 0` at L-corners, straight edges, and blobs.
 */
function chessResponse(smooth: Float32Array, w: number, cx: number, cy: number): number {
  const ring = new Float64Array(16);
  for (let k = 0; k < 16; k += 1) {
    const sx = cx + (RING_DX[k] ?? 0);
    const sy = cy + (RING_DY[k] ?? 0);
    ring[k] = smooth[sy * w + sx] ?? 0;
  }
  let best = 0;
  for (let k = 0; k < 4; k += 1) {
    const r0 = ring[k] ?? 0;
    const r4 = ring[k + 4] ?? 0;
    const r8 = ring[k + 8] ?? 0;
    const r12 = ring[k + 12] ?? 0;
    const sumResp = Math.abs(r0 + r8 - (r4 + r12));
    const diffResp = Math.abs(r0 - r8) + Math.abs(r4 - r12);
    const score = sumResp - diffResp;
    if (score > best) best = score;
  }
  return best;
}

/**
 * Sub-pixel corner refinement (`cornerSubPix` gradient-orthogonality solver):
 * finds `q` minimizing `sum_p ((g(p) . (q - p))^2)` over a `(2r+1)x(2r+1)` window.
 */
function refineCorner(smooth: Float32Array, w: number, h: number, x0: number, y0: number): Point2 {
  let qx = x0;
  let qy = y0;
  const r = 4;
  for (let iter = 0; iter < 6; iter += 1) {
    const ix = Math.round(qx);
    const iy = Math.round(qy);
    if (ix - r - 1 < 0 || iy - r - 1 < 0 || ix + r + 1 >= w || iy + r + 1 >= h) break;
    let a00 = 0;
    let a01 = 0;
    let a11 = 0;
    let b0 = 0;
    let b1 = 0;
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        const px = ix + dx;
        const py = iy + dy;
        const idx = py * w + px;
        const gx = ((smooth[idx + 1] ?? 0) - (smooth[idx - 1] ?? 0)) * 0.5;
        const gy = ((smooth[idx + w] ?? 0) - (smooth[idx - w] ?? 0)) * 0.5;
        const wt = Math.exp(-(dx * dx + dy * dy) / (2 * 2.2 * 2.2));
        const gxx = gx * gx * wt;
        const gxy = gx * gy * wt;
        const gyy = gy * gy * wt;
        a00 += gxx;
        a01 += gxy;
        a11 += gyy;
        b0 += gxx * px + gxy * py;
        b1 += gxy * px + gyy * py;
      }
    }
    const det = a00 * a11 - a01 * a01;
    if (Math.abs(det) < 1e-6) break;
    const nx = (a11 * b0 - a01 * b1) / det;
    const ny = (a00 * b1 - a01 * b0) / det;
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || Math.hypot(nx - x0, ny - y0) > 4) {
      break;
    }
    const step = Math.hypot(nx - qx, ny - qy);
    qx = nx;
    qy = ny;
    if (step < 1e-3) break;
  }
  return { x: qx + 0.5, y: qy + 0.5 };
}

/** Finds strong ChESS X-junction candidates in `img` with non-max suppression and sub-pixel fit. */
function findCornerCandidates(
  img: GrayImage,
  smooth: Float32Array,
  maxCount: number,
): readonly Candidate[] {
  const { width: w, height: h } = img;
  const margin = 6;
  const resp = new Float32Array(w * h);

  for (let y = margin; y < h - margin; y += 1) {
    const row = y * w;
    for (let x = margin; x < w - margin; x += 1) {
      const s = chessResponse(smooth, w, x, y);
      if (s > 90) resp[row + x] = s;
    }
  }

  const nmsR = 5;
  const raw: Candidate[] = [];
  for (let y = margin; y < h - margin; y += 1) {
    const row = y * w;
    for (let x = margin; x < w - margin; x += 1) {
      const v = resp[row + x] ?? 0;
      if (v <= 0) continue;
      let isMax = true;
      for (let dy = -nmsR; dy <= nmsR && isMax; dy += 1) {
        const r = (y + dy) * w;
        for (let dx = -nmsR; dx <= nmsR; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          if ((resp[r + x + dx] ?? 0) > v) {
            isMax = false;
            break;
          }
        }
      }
      if (!isMax) continue;
      const refined = refineCorner(smooth, w, h, x, y);
      raw.push({ x: refined.x, y: refined.y, score: v });
    }
  }

  raw.sort((a, b) => b.score - a.score);
  const deduped: Candidate[] = [];
  for (const c of raw) {
    if (deduped.some((k) => Math.hypot(k.x - c.x, k.y - c.y) < 7)) continue;
    deduped.push(c);
    if (deduped.length >= maxCount) break;
  }
  return deduped;
}

function key(c: number, r: number): string {
  return `${String(c)},${String(r)}`;
}

function sampleSmooth(smooth: Float32Array, w: number, h: number, p: Point2): number {
  const x = Math.max(0, Math.min(w - 1, Math.round(p.x)));
  const y = Math.max(0, Math.min(h - 1, Math.round(p.y)));
  return smooth[y * w + x] ?? 0;
}

function findNearestUnused(
  candidates: readonly Candidate[],
  used: ReadonlySet<number>,
  target: Point2,
  maxRadius: number,
): number | null {
  let bestIdx: number | null = null;
  let bestD = maxRadius;
  for (let i = 0; i < candidates.length; i += 1) {
    if (used.has(i)) continue;
    const c = candidates[i];
    if (!c) continue;
    const d = Math.hypot(c.x - target.x, c.y - target.y);
    if (d < bestD) {
      bestD = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function medianNearestDist(candidates: readonly Candidate[]): number {
  const dists: number[] = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const a = candidates[i];
    if (!a) continue;
    let best = Infinity;
    for (let j = 0; j < candidates.length; j += 1) {
      if (i === j) continue;
      const b = candidates[j];
      if (!b) continue;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d < best) best = d;
    }
    if (Number.isFinite(best)) dists.push(best);
  }
  dists.sort((a, b) => a - b);
  return dists[Math.floor(dists.length / 2)] ?? 30;
}

type GridCell = { readonly c: number; readonly r: number; readonly idx: number };

function fitGridHomography(cells: readonly GridCell[], candidates: readonly Candidate[]) {
  if (cells.length < 6) return null;
  const src = cells.map((cell) => ({ x: cell.c, y: cell.r }));
  const dst = cells.map((cell) => candidates[cell.idx] as Candidate);
  const h = solveHomography(src, dst);
  if (h !== null && homographyResidualRms(h, src, dst) > 4) return null;
  return h;
}

function predictGridNeighbor(
  candidates: readonly Candidate[],
  grid: ReadonlyMap<string, GridCell>,
  cell: GridCell,
  dc: number,
  dr: number,
  h: ReturnType<typeof solveHomography>,
): { readonly pred: Point2; readonly tol: number } | null {
  const cur = candidates[cell.idx] as Candidate;
  const nc = cell.c + dc;
  const nr = cell.r + dr;
  if (h !== null) {
    const pred = applyHomography(h, { x: nc, y: nr });
    return { pred, tol: Math.max(8, Math.hypot(pred.x - cur.x, pred.y - cur.y) * 0.35) };
  }
  const prev = grid.get(key(cell.c - dc, cell.r - dr));
  if (prev) {
    const pp = candidates[prev.idx] as Candidate;
    return {
      pred: { x: cur.x + (cur.x - pp.x), y: cur.y + (cur.y - pp.y) },
      tol: Math.hypot(cur.x - pp.x, cur.y - pp.y) * 0.35,
    };
  }
  const orthA = grid.get(key(cell.c + dr, cell.r - dc));
  const orthB = grid.get(key(nc + dr, nr - dc));
  if (orthA && orthB) {
    const oa = candidates[orthA.idx] as Candidate;
    const ob = candidates[orthB.idx] as Candidate;
    return {
      pred: { x: cur.x + (ob.x - oa.x), y: cur.y + (ob.y - oa.y) },
      tol: Math.hypot(ob.x - oa.x, ob.y - oa.y) * 0.35,
    };
  }
  return null;
}

function growSeedQuad(
  candidates: readonly Candidate[],
  seedIdx: number,
  uIdx: number,
  vIdx: number,
  diagIdx: number,
): readonly GridCell[] {
  const grid = new Map<string, GridCell>();
  const used = new Set<number>();
  const put = (c: number, r: number, idx: number): void => {
    grid.set(key(c, r), { c, r, idx });
    used.add(idx);
  };
  put(0, 0, seedIdx);
  put(1, 0, uIdx);
  put(0, 1, vIdx);
  put(1, 1, diagIdx);

  let progress = true;
  while (progress) {
    progress = false;
    const cells = [...grid.values()];
    const h = fitGridHomography(cells, candidates);
    const tried = new Set<string>();
    for (const cell of cells) {
      for (const [dc, dr] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nc = cell.c + dc;
        const nr = cell.r + dr;
        const k = key(nc, nr);
        if (grid.has(k) || tried.has(k)) continue;
        tried.add(k);
        const target = predictGridNeighbor(candidates, grid, cell, dc, dr, h);
        if (!target) continue;
        const hit = findNearestUnused(candidates, used, target.pred, target.tol);
        if (hit !== null) {
          put(nc, nr, hit);
          progress = true;
        }
      }
    }
  }
  return [...grid.values()];
}

function tryGrowFromSeed(
  candidates: readonly Candidate[],
  seedIdx: number,
  spacing: number,
): readonly GridCell[] | null {
  const seed = candidates[seedIdx];
  if (!seed) return null;

  const neighbors = candidates
    .map((p, idx) => ({ idx, p, d: Math.hypot(p.x - seed.x, p.y - seed.y) }))
    .filter((n) => n.idx !== seedIdx && n.d >= spacing * 0.55 && n.d <= spacing * 2.1)
    .sort((a, b) => a.d - b.d)
    .slice(0, 6);

  if (neighbors.length < 2) return null;

  for (let i = 0; i < neighbors.length; i += 1) {
    const na = neighbors[i];
    if (!na) continue;
    const ux = na.p.x - seed.x;
    const uy = na.p.y - seed.y;
    for (let j = i + 1; j < neighbors.length; j += 1) {
      const nb = neighbors[j];
      if (!nb) continue;
      const vx = nb.p.x - seed.x;
      const vy = nb.p.y - seed.y;
      if (Math.abs((ux * vx + uy * vy) / (na.d * nb.d)) > 0.72) continue;
      const ratio = na.d / nb.d;
      if (ratio < 0.45 || ratio > 2.2) continue;

      const cross = ux * vy - uy * vx;
      const u = cross >= 0 ? na : nb;
      const v = cross >= 0 ? nb : na;
      const diagPred = { x: u.p.x + v.p.x - seed.x, y: u.p.y + v.p.y - seed.y };
      const diagIdx = findNearestUnused(
        candidates,
        new Set([seedIdx, u.idx, v.idx]),
        diagPred,
        Math.min(u.d, v.d) * 0.35,
      );
      if (diagIdx === null) continue;
      const grown = growSeedQuad(candidates, seedIdx, u.idx, v.idx, diagIdx);
      if (grown.length >= 4) return grown;
    }
  }
  return null;
}

/**
 * Verifies alternating square interiors across the full `(cols + 1) x (rows + 1)` board so noise
 * or partial matches cannot masquerade as a checkerboard.
 */
function verifyCheckerPolarity(
  smooth: Float32Array,
  w: number,
  h: number,
  cols: number,
  rows: number,
  corners: readonly Point2[],
): boolean {
  const src: Point2[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      src.push({ x: c + 1, y: r + 1 });
    }
  }
  const planeToImg = solveHomography(src, corners);
  if (planeToImg === null) return false;
  if (homographyResidualRms(planeToImg, src, corners) > 1.8) return false;

  let evenSum = 0;
  let evenCount = 0;
  let oddSum = 0;
  let oddCount = 0;
  const grid = new Float64Array((cols + 1) * (rows + 1));

  for (let r = 0; r <= rows; r += 1) {
    for (let c = 0; c <= cols; c += 1) {
      const p = applyHomography(planeToImg, { x: c + 0.5, y: r + 0.5 });
      if (p.x < 1 || p.y < 1 || p.x >= w - 1 || p.y >= h - 1) return false;
      const lum = sampleSmooth(smooth, w, h, p);
      grid[r * (cols + 1) + c] = lum;
      if ((c + r) % 2 === 0) {
        evenSum += lum;
        evenCount += 1;
      } else {
        oddSum += lum;
        oddCount += 1;
      }
    }
  }
  const evenMean = evenSum / evenCount;
  const oddMean = oddSum / oddCount;
  const gap = Math.abs(evenMean - oddMean);
  if (gap < 45) return false;

  const mid = (evenMean + oddMean) * 0.5;
  const evenIsBright = evenMean > mid;
  for (let r = 0; r <= rows; r += 1) {
    for (let c = 0; c <= cols; c += 1) {
      const v = grid[r * (cols + 1) + c] ?? mid;
      const wantBright = ((c + r) % 2 === 0) === evenIsBright;
      if (wantBright ? v <= mid : v >= mid) return false;
    }
  }
  return true;
}

function extractOrderedGrid(
  cells: readonly GridCell[],
  candidates: readonly Candidate[],
  cols: number,
  rows: number,
): readonly Point2[] | null {
  let minC = Infinity;
  let maxC = -Infinity;
  let minR = Infinity;
  let maxR = -Infinity;
  for (const cell of cells) {
    minC = Math.min(minC, cell.c);
    maxC = Math.max(maxC, cell.c);
    minR = Math.min(minR, cell.r);
    maxR = Math.max(maxR, cell.r);
  }
  const spanC = maxC - minC + 1;
  const spanR = maxR - minR + 1;
  const matchesNormal = spanC === cols && spanR === rows;
  const matchesTransposed = spanC === rows && spanR === cols;
  if (!matchesNormal && !matchesTransposed) return null;
  if (cells.length !== cols * rows) return null;

  const map = new Map<string, Point2>();
  for (const cell of cells) {
    const p = candidates[cell.idx];
    if (!p) return null;
    map.set(key(cell.c - minC, cell.r - minR), { x: p.x, y: p.y });
  }

  const out: Point2[] = [];
  if (matchesNormal) {
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const pt = map.get(key(c, r));
        if (!pt) return null;
        out.push(pt);
      }
    }
  } else {
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const pt = map.get(key(r, c));
        if (!pt) return null;
        out.push(pt);
      }
    }
  }
  return out;
}

/**
 * Detects `cols * rows` inner checkerboard corners in consistent row-major order, or `null` when
 * no matching checkerboard is present.
 */
export function detectCheckerboard(
  image: GrayImage,
  cols: number,
  rows: number,
): readonly Point2[] | null {
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 2 || rows < 2) return null;
  if (image.width < 16 || image.height < 16 || image.data.length < image.width * image.height) {
    return null;
  }

  const smooth = blurGray(image);
  const candidates = findCornerCandidates(image, smooth, Math.max(cols * rows * 3, 120));
  if (candidates.length < cols * rows) return null;

  const spacing = medianNearestDist(candidates);
  const cx = image.width / 2;
  const cy = image.height / 2;
  const seedOrder = candidates
    .map((p, idx) => ({ idx, dist: Math.hypot(p.x - cx, p.y - cy) }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, Math.min(20, candidates.length));

  for (const seed of seedOrder) {
    const cells = tryGrowFromSeed(candidates, seed.idx, spacing);
    if (!cells) continue;
    const ordered = extractOrderedGrid(cells, candidates, cols, rows);
    if (!ordered) continue;
    if (verifyCheckerPolarity(smooth, image.width, image.height, cols, rows, ordered)) {
      return ordered;
    }
  }
  return null;
}
