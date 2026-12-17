import type { Homography, Point2 } from './types';
import { at } from './util';

/** The identity transform. */
export const IDENTITY_HOMOGRAPHY: Homography = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const PIVOT_EPS = 1e-10;

/** Maps a point through `h` (projective divide included). Non-finite output if the point is on the horizon. */
export function applyHomography(h: Homography, p: Point2): Point2 {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  return {
    x: (h[0] * p.x + h[1] * p.y + h[2]) / w,
    y: (h[3] * p.x + h[4] * p.y + h[5]) / w,
  };
}

function scaled(m: Homography, k: number): Homography {
  return [m[0] * k, m[1] * k, m[2] * k, m[3] * k, m[4] * k, m[5] * k, m[6] * k, m[7] * k, m[8] * k];
}

function normalisedByH33(m: Homography): Homography {
  return Math.abs(m[8]) > 1e-12 ? scaled(m, 1 / m[8]) : m;
}

function mul3(a: Homography, b: Homography): Homography {
  const r = (i: number, j: number): number =>
    at(a, i * 3) * at(b, j) + at(a, i * 3 + 1) * at(b, 3 + j) + at(a, i * 3 + 2) * at(b, 6 + j);
  return [r(0, 0), r(0, 1), r(0, 2), r(1, 0), r(1, 1), r(1, 2), r(2, 0), r(2, 1), r(2, 2)];
}

/** Matrix product `a * b`: the result applies `b` first, then `a`. */
export function composeHomography(a: Homography, b: Homography): Homography {
  return normalisedByH33(mul3(a, b));
}

/** Inverse transform, or `null` when `h` is (numerically) singular. */
export function invertHomography(h: Homography): Homography | null {
  const [a, b, c, d, e, f, g, hh, i] = h;
  const c11 = e * i - f * hh;
  const c12 = -(d * i - f * g);
  const c13 = d * hh - e * g;
  const det = a * c11 + b * c12 + c * c13;
  const rows = [Math.hypot(a, b, c), Math.hypot(d, e, f), Math.hypot(g, hh, i)];
  const scale = at(rows, 0) * at(rows, 1) * at(rows, 2);
  if (!Number.isFinite(det) || scale === 0 || Math.abs(det) < 1e-12 * scale) {
    return null;
  }
  const k = 1 / det;
  return normalisedByH33([
    c11 * k,
    -(b * i - c * hh) * k,
    (b * f - c * e) * k,
    c12 * k,
    (a * i - c * g) * k,
    -(a * f - c * d) * k,
    c13 * k,
    -(a * hh - b * g) * k,
    (a * e - b * d) * k,
  ]);
}

/** Root-mean-square distance (in destination units) between `h(src)` and `dst`. */
export function homographyResidualRms(
  h: Homography,
  src: readonly Point2[],
  dst: readonly Point2[],
): number {
  const n = Math.min(src.length, dst.length);
  if (n === 0) {
    return 0;
  }
  let sum = 0;
  for (let i = 0; i < n; i += 1) {
    const q = applyHomography(h, src[i] ?? { x: 0, y: 0 });
    const t = dst[i] ?? { x: 0, y: 0 };
    sum += (q.x - t.x) ** 2 + (q.y - t.y) ** 2;
  }
  return Math.sqrt(sum / n);
}

type Normalised = { readonly t: Homography; readonly pts: readonly Point2[] };

/** Hartley normalisation: centroid at the origin, mean distance sqrt(2). */
function normalise(pts: readonly Point2[]): Normalised | null {
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  cx /= pts.length;
  cy /= pts.length;
  let d = 0;
  for (const p of pts) {
    d += Math.hypot(p.x - cx, p.y - cy);
  }
  d /= pts.length;
  if (!(d > 1e-12) || !Number.isFinite(d)) {
    return null;
  }
  const s = Math.SQRT2 / d;
  return {
    t: [s, 0, -s * cx, 0, s, -s * cy, 0, 0, 1],
    pts: pts.map((p) => ({ x: (p.x - cx) * s, y: (p.y - cy) * s })),
  };
}

/** Gaussian elimination with partial pivoting on an n x (n+1) augmented row-major matrix. */
function solveAugmented(m: Float64Array, n: number): Float64Array | null {
  const w = n + 1;
  for (let col = 0; col < n; col += 1) {
    let best = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(at(m, r * w + col)) > Math.abs(at(m, best * w + col))) {
        best = r;
      }
    }
    if (Math.abs(at(m, best * w + col)) < PIVOT_EPS) {
      return null;
    }
    if (best !== col) {
      for (let k = 0; k < w; k += 1) {
        const tmp = at(m, col * w + k);
        m[col * w + k] = at(m, best * w + k);
        m[best * w + k] = tmp;
      }
    }
    const pivot = at(m, col * w + col);
    for (let r = col + 1; r < n; r += 1) {
      const f = at(m, r * w + col) / pivot;
      if (f !== 0) {
        for (let k = col; k < w; k += 1) {
          m[r * w + k] = at(m, r * w + k) - f * at(m, col * w + k);
        }
      }
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r -= 1) {
    let s = at(m, r * w + n);
    for (let k = r + 1; k < n; k += 1) {
      s -= at(m, r * w + k) * at(x, k);
    }
    x[r] = s / at(m, r * w + r);
  }
  return x;
}

/** Accumulates the normal equations `A^T A h = A^T b` (h33 fixed to 1) for normalised points. */
function normalEquations(src: readonly Point2[], dst: readonly Point2[]): Float64Array {
  const m = new Float64Array(8 * 9);
  const add = (row: readonly number[], rhs: number): void => {
    for (let i = 0; i < 8; i += 1) {
      const ri = at(row, i);
      for (let j = 0; j < 8; j += 1) {
        m[i * 9 + j] = at(m, i * 9 + j) + ri * at(row, j);
      }
      m[i * 9 + 8] = at(m, i * 9 + 8) + ri * rhs;
    }
  };
  for (let i = 0; i < src.length; i += 1) {
    const { x, y } = src[i] ?? { x: 0, y: 0 };
    const { x: u, y: v } = dst[i] ?? { x: 0, y: 0 };
    add([x, y, 1, 0, 0, 0, -u * x, -u * y], u);
    add([0, 0, 0, x, y, 1, -v * x, -v * y], v);
  }
  return m;
}

/**
 * Direct linear transform with Hartley normalisation: least-squares homography mapping `src` to `dst`.
 * Needs at least 4 correspondences; returns `null` for degenerate (collinear/coincident) input.
 */
export function solveHomography(src: readonly Point2[], dst: readonly Point2[]): Homography | null {
  if (src.length < 4 || src.length !== dst.length) {
    return null;
  }
  const ns = normalise(src);
  const nd = normalise(dst);
  if (ns === null || nd === null) {
    return null;
  }
  const x = solveAugmented(normalEquations(ns.pts, nd.pts), 8);
  if (x === null) {
    return null;
  }
  const hn: Homography = [
    at(x, 0),
    at(x, 1),
    at(x, 2),
    at(x, 3),
    at(x, 4),
    at(x, 5),
    at(x, 6),
    at(x, 7),
    1,
  ];
  const td = nd.t;
  const tdInv: Homography = [1 / td[0], 0, -td[2] / td[0], 0, 1 / td[4], -td[5] / td[4], 0, 0, 1];
  const full = mul3(tdInv, mul3(hn, ns.t));
  if (!(Math.abs(full[8]) > 1e-12) || full.some((v) => !Number.isFinite(v))) {
    return null;
  }
  return scaled(full, 1 / full[8]);
}
