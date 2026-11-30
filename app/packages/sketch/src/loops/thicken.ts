import type { Vec2Mm } from '@3da/core';

const MITER_LIMIT = 4;

function unit(dx: number, dy: number): { x: number; y: number } {
  const len = Math.hypot(dx, dy);
  return len < 1e-12 ? { x: 0, y: 0 } : { x: dx / len, y: dy / len };
}

function dedupe(points: readonly Vec2Mm[]): Vec2Mm[] {
  const out: Vec2Mm[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 1e-9) out.push(p);
  }
  return out;
}

function offsetSide(points: readonly Vec2Mm[], d: number): Vec2Mm[] {
  const n = points.length;
  const out: Vec2Mm[] = [];
  for (let i = 0; i < n; i += 1) {
    const p = points[i] as Vec2Mm;
    const prev = points[i - 1];
    const next = points[i + 1];
    const tin = prev ? unit(p.x - prev.x, p.y - prev.y) : null;
    const tout = next ? unit(next.x - p.x, next.y - p.y) : null;
    const nin = tin ? { x: -tin.y, y: tin.x } : null;
    const nout = tout ? { x: -tout.y, y: tout.x } : null;
    if (nin && nout) {
      const bis = unit(nin.x + nout.x, nin.y + nout.y);
      const cos = bis.x * nout.x + bis.y * nout.y;
      if (cos < 1 / MITER_LIMIT) {
        // Too sharp for a miter: bevel with two points.
        out.push({ x: p.x + nin.x * d, y: p.y + nin.y * d });
        out.push({ x: p.x + nout.x * d, y: p.y + nout.y * d });
      } else {
        const m = d / cos;
        out.push({ x: p.x + bis.x * m, y: p.y + bis.y * m });
      }
    } else {
      const nn = (nin ?? nout) as { x: number; y: number };
      out.push({ x: p.x + nn.x * d, y: p.y + nn.y * d });
    }
  }
  return out;
}

/** Signed area of a closed polygon (positive = counter-clockwise). */
export function polygonAreaMm2(points: readonly Vec2Mm[]): number {
  let a = 0;
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i] as Vec2Mm;
    const q = points[(i + 1) % points.length] as Vec2Mm;
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

/**
 * Thickens an open polyline into a closed outline, centred on the line (half the thickness each
 * side), with mitred joins and square ends. Returns a counter-clockwise polygon, or null when the
 * input is degenerate or the thickness is not positive.
 */
export function thickenOpenPolylineMm(
  points: readonly Vec2Mm[],
  thicknessMm: number,
): readonly Vec2Mm[] | null {
  const pts = dedupe(points);
  if (pts.length < 2 || !(thicknessMm > 0) || !Number.isFinite(thicknessMm)) return null;
  const half = thicknessMm / 2;
  const left = offsetSide(pts, half);
  const right = offsetSide(pts, -half);
  const outline = [...left, ...right.reverse()];
  if (Math.abs(polygonAreaMm2(outline)) < 1e-9) return null;
  return polygonAreaMm2(outline) < 0 ? outline.reverse() : outline;
}
