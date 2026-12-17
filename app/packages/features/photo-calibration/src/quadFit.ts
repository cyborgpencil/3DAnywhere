import type { Point2 } from './types';
import { at } from './util';

/** Dark pixels of one connected component: `queue[0..count)` are pixel indices, `mask` is non-zero for dark pixels. */
export type PixelSet = {
  readonly width: number;
  readonly mask: Uint8Array;
  readonly queue: Int32Array;
  readonly count: number;
};

/** Four corners, clockwise in image coordinates (y down). */
export type Quad = readonly [Point2, Point2, Point2, Point2];

function pixelAt(ps: PixelSet, k: number): Point2 {
  const idx = at(ps.queue, k);
  const x = idx % ps.width;
  return { x: x + 0.5, y: (idx - x) / ps.width + 0.5 };
}

function farthestFrom(ps: PixelSet, o: Point2): Point2 {
  let best = o;
  let bestD = -1;
  for (let k = 0; k < ps.count; k += 1) {
    const p = pixelAt(ps, k);
    const d = (p.x - o.x) ** 2 + (p.y - o.y) ** 2;
    if (d > bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** Signed shoelace area; positive for clockwise corners in a y-down frame. */
export function quadArea(q: Quad): number {
  let s = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    if (a !== undefined && b !== undefined) {
      s += a.x * b.y - b.x * a.y;
    }
  }
  return s / 2;
}

/** True when the quad is convex, clockwise, big enough and not extremely skewed. */
export function isPlausibleQuad(q: Quad, minSide: number): boolean {
  let minLen = Infinity;
  let maxLen = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    if (a === undefined || b === undefined || c === undefined) {
      return false;
    }
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    minLen = Math.min(minLen, len);
    maxLen = Math.max(maxLen, len);
    if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= 0) {
      return false;
    }
  }
  return (
    minLen >= minSide * 0.6 && minLen / maxLen >= 0.2 && quadArea(q) >= minSide * minSide * 0.5
  );
}

/** Four corner candidates from the component's pixels: farthest from centroid, farthest from that, then the widest points to either side of that diagonal. */
export function extremeQuad(ps: PixelSet): Quad | null {
  let cx = 0;
  let cy = 0;
  for (let k = 0; k < ps.count; k += 1) {
    const p = pixelAt(ps, k);
    cx += p.x;
    cy += p.y;
  }
  const p0 = farthestFrom(ps, { x: cx / ps.count, y: cy / ps.count });
  const p2 = farthestFrom(ps, p0);
  const dx = p2.x - p0.x;
  const dy = p2.y - p0.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) {
    return null;
  }
  let hi = 0;
  let lo = 0;
  let p1 = p0;
  let p3 = p0;
  for (let k = 0; k < ps.count; k += 1) {
    const p = pixelAt(ps, k);
    const s = (dx * (p.y - p0.y) - dy * (p.x - p0.x)) / len;
    if (s > hi) {
      hi = s;
      p1 = p;
    } else if (s < lo) {
      lo = s;
      p3 = p;
    }
  }
  if (hi < len * 0.1 || -lo < len * 0.1) {
    return null;
  }
  const q: Quad = [p0, p1, p2, p3];
  return quadArea(q) > 0 ? q : [p0, p3, p2, p1];
}

type Line = { readonly p: Point2; readonly d: Point2 };

/** Total-least-squares line through points, with one outlier-rejection pass, pushed `outward` px away from `inside`. */
function fitLine(pts: readonly Point2[], inside: Point2, outward: number): Line | null {
  let use = pts;
  for (let pass = 0; pass < 2; pass += 1) {
    if (use.length < 6) {
      return null;
    }
    let mx = 0;
    let my = 0;
    for (const p of use) {
      mx += p.x;
      my += p.y;
    }
    mx /= use.length;
    my /= use.length;
    let sxx = 0;
    let sxy = 0;
    let syy = 0;
    for (const p of use) {
      sxx += (p.x - mx) ** 2;
      sxy += (p.x - mx) * (p.y - my);
      syy += (p.y - my) ** 2;
    }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    const d = { x: Math.cos(ang), y: Math.sin(ang) };
    const resid = (p: Point2): number => (p.x - mx) * -d.y + (p.y - my) * d.x;
    if (pass === 1) {
      let n = { x: -d.y, y: d.x };
      if ((inside.x - mx) * n.x + (inside.y - my) * n.y > 0) {
        n = { x: -n.x, y: -n.y };
      }
      return { p: { x: mx + n.x * outward, y: my + n.y * outward }, d };
    }
    const rms = Math.sqrt(use.reduce((s, p) => s + resid(p) ** 2, 0) / use.length);
    const limit = Math.max(0.8, 2.5 * rms);
    use = use.filter((p) => Math.abs(resid(p)) <= limit);
  }
  return null;
}

function intersect(a: Line, b: Line): Point2 | null {
  const den = a.d.x * b.d.y - a.d.y * b.d.x;
  if (Math.abs(den) < 1e-6) {
    return null;
  }
  const t = ((b.p.x - a.p.x) * b.d.y - (b.p.y - a.p.y) * b.d.x) / den;
  return { x: a.p.x + a.d.x * t, y: a.p.y + a.d.y * t };
}

function boundaryByEdge(ps: PixelSet, q: Quad, height: number): Point2[][] {
  const sides: Point2[][] = [[], [], [], []];
  const side = (i: number): { a: Point2; len: number; ux: number; uy: number } => {
    const a = q[i] ?? { x: 0, y: 0 };
    const b = q[(i + 1) % 4] ?? a;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    return { a, len, ux: (b.x - a.x) / len, uy: (b.y - a.y) / len };
  };
  const geo = [side(0), side(1), side(2), side(3)];
  const w = ps.width;
  for (let k = 0; k < ps.count; k += 1) {
    const idx = at(ps.queue, k);
    const x = idx % w;
    const y = (idx - x) / w;
    const edge =
      x === 0 ||
      y === 0 ||
      x === w - 1 ||
      y === height - 1 ||
      at(ps.mask, idx - 1) === 0 ||
      at(ps.mask, idx + 1) === 0 ||
      at(ps.mask, idx - w) === 0 ||
      at(ps.mask, idx + w) === 0;
    if (!edge) {
      continue;
    }
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < 4; i += 1) {
      const g = geo[i];
      if (g === undefined) {
        continue;
      }
      const rx = x + 0.5 - g.a.x;
      const ry = y + 0.5 - g.a.y;
      const t = (rx * g.ux + ry * g.uy) / g.len;
      const dist = Math.abs(rx * g.uy - ry * g.ux);
      if (t >= 0.1 && t <= 0.9 && dist < bestDist && dist <= Math.max(2, 0.07 * g.len)) {
        best = i;
        bestDist = dist;
      }
    }
    sides[best]?.push({ x: x + 0.5, y: y + 0.5 });
  }
  return sides;
}

/**
 * Sub-pixel corner refinement: fits a line to the component's boundary pixels along each quad side
 * (shifted 0.5 px outward because boundary pixel centres lie inside the true edge on average)
 * and intersects neighbouring lines. Falls back to the input quad when a fit fails or drifts.
 */
export function refineQuad(ps: PixelSet, q: Quad, imageHeight: number): Quad {
  const sides = boundaryByEdge(ps, q, imageHeight);
  const centre = {
    x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4,
    y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4,
  };
  const lines = sides.map((pts) => fitLine(pts, centre, 0.5));
  const out: Point2[] = [];
  for (let i = 0; i < 4; i += 1) {
    const prev = lines[(i + 3) % 4];
    const next = lines[i];
    const orig = q[i] ?? centre;
    const c =
      prev !== null && prev !== undefined && next !== null && next !== undefined
        ? intersect(prev, next)
        : null;
    const side = Math.hypot((q[(i + 1) % 4]?.x ?? 0) - orig.x, (q[(i + 1) % 4]?.y ?? 0) - orig.y);
    if (c === null || Math.hypot(c.x - orig.x, c.y - orig.y) > 3 + 0.05 * side) {
      return q;
    }
    out.push(c);
  }
  const [a, b, c, d] = out;
  return a !== undefined && b !== undefined && c !== undefined && d !== undefined
    ? [a, b, c, d]
    : q;
}
