import type { ParametricContourBuildSpec, Vec2Mm } from '@3da/core';
import type { GripTileContourSpec } from './gripPatternTypes';

function sampleArc3Pt(start: Vec2Mm, mid: Vec2Mm, end: Vec2Mm, steps = 5): Vec2Mm[] {
  const ax = start.x;
  const ay = start.y;
  const bx = mid.x;
  const by = mid.y;
  const cx = end.x;
  const cy = end.y;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-7) return [end];
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
  const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  const r = Math.hypot(ax - ux, ay - uy);
  const t0 = Math.atan2(ay - uy, ax - ux);
  const tm = Math.atan2(by - uy, bx - ux);
  const t1 = Math.atan2(cy - uy, cx - ux);
  const wrap = (a: number): number => {
    let v = a;
    while (v <= -Math.PI) v += 2 * Math.PI;
    while (v > Math.PI) v -= 2 * Math.PI;
    return v;
  };
  let span = wrap(t1 - t0);
  const midOff = wrap(tm - t0);
  if ((span > 0 && (midOff < 0 || midOff > span)) || (span < 0 && (midOff > 0 || midOff < span))) {
    span = span > 0 ? span - 2 * Math.PI : span + 2 * Math.PI;
  }
  const pts: Vec2Mm[] = [];
  for (let i = 1; i <= steps; i += 1) {
    const a = t0 + (span * i) / steps;
    pts.push({ x: ux + r * Math.cos(a), y: uy + r * Math.sin(a) });
  }
  return pts;
}

/** Flattens a 2D `ParametricContourBuildSpec` (lines + 3-pt arcs) into a closed polygon loop. */
export function flattenTileContour(contour: ParametricContourBuildSpec | null): Vec2Mm[] {
  if (!contour) return [];
  const pts: Vec2Mm[] = [{ x: contour.start.x, y: contour.start.y }];
  let cur: Vec2Mm = contour.start;
  for (const seg of contour.segments) {
    if (seg.kind === 'arc') {
      pts.push(...sampleArc3Pt(cur, seg.mid, seg.to));
    } else {
      pts.push({ x: seg.to.x, y: seg.to.y });
    }
    cur = { x: seg.to.x, y: seg.to.y };
  }
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (first && last && Math.hypot(last.x - first.x, last.y - first.y) < 1e-5) pts.pop();
  return pts;
}

const DIAMOND_CONTOUR: ParametricContourBuildSpec = {
  start: { x: 0, y: -0.46 },
  segments: [
    { kind: 'line', to: { x: 0.48, y: 0 } },
    { kind: 'line', to: { x: 0, y: 0.46 } },
    { kind: 'line', to: { x: -0.48, y: 0 } },
    { kind: 'line', to: { x: 0, y: -0.46 } },
  ],
};

// Closed point-up heart contour in normalized tile coords (+y aligns with +Z cylinder axis).
const HEART_CONTOUR: ParametricContourBuildSpec = {
  start: { x: 0, y: 0.43 },
  segments: [
    { kind: 'line', to: { x: 0.42, y: -0.07 } },
    { kind: 'arc', mid: { x: 0.21, y: -0.39 }, to: { x: 0, y: -0.22 } },
    { kind: 'arc', mid: { x: -0.21, y: -0.39 }, to: { x: -0.42, y: -0.07 } },
    { kind: 'line', to: { x: 0, y: 0.43 } },
  ],
};

const RIDGE_CONTOUR: ParametricContourBuildSpec = {
  start: { x: -0.24, y: -0.49 },
  segments: [
    { kind: 'line', to: { x: 0.24, y: -0.49 } },
    { kind: 'line', to: { x: 0.24, y: 0.49 } },
    { kind: 'line', to: { x: -0.24, y: 0.49 } },
    { kind: 'line', to: { x: -0.24, y: -0.49 } },
  ],
};

const DOTS_CONTOUR: ParametricContourBuildSpec = {
  start: { x: 0.36, y: 0 },
  segments: [
    { kind: 'arc', mid: { x: 0.36 * Math.SQRT1_2, y: 0.36 * Math.SQRT1_2 }, to: { x: 0, y: 0.36 } },
    {
      kind: 'arc',
      mid: { x: -0.36 * Math.SQRT1_2, y: 0.36 * Math.SQRT1_2 },
      to: { x: -0.36, y: 0 },
    },
    {
      kind: 'arc',
      mid: { x: -0.36 * Math.SQRT1_2, y: -0.36 * Math.SQRT1_2 },
      to: { x: 0, y: -0.36 },
    },
    {
      kind: 'arc',
      mid: { x: 0.36 * Math.SQRT1_2, y: -0.36 * Math.SQRT1_2 },
      to: { x: 0.36, y: 0 },
    },
  ],
};

const TILE_MAP = new Map<string, GripTileContourSpec>();

/** Registers (or overrides) a data-driven 2D tile contour in the grip pattern registry. */
export function registerGripTile(spec: GripTileContourSpec): GripTileContourSpec {
  const withPoly: GripTileContourSpec = {
    ...spec,
    polygon: spec.polygon ?? flattenTileContour(spec.contour),
  };
  TILE_MAP.set(spec.id, withPoly);
  return withPoly;
}

registerGripTile({
  id: 'diamond',
  label: 'Diamond knurl',
  contour: DIAMOND_CONTOUR,
  rowStagger: 0.5,
  bevelFraction: 0.24,
  helixMode: 'cross-knurl',
  samplesPerTile: 2,
  slicesPerRow: 2,
  valleyBias: 0.12,
});

registerGripTile({
  id: 'heart',
  label: 'Raised hearts',
  contour: HEART_CONTOUR,
  rowStagger: 0.5,
  bevelFraction: 0.22,
  helixMode: 'twist',
  samplesPerTile: 2,
  slicesPerRow: 2,
  valleyBias: 0.12,
});

registerGripTile({
  id: 'ridges',
  label: 'Ridges (flutes)',
  contour: RIDGE_CONTOUR,
  rowStagger: 0,
  bevelFraction: 0.14,
  helixMode: 'twist',
  samplesPerTile: 2,
  slicesPerRow: 2,
  valleyBias: 0.05,
});

registerGripTile({
  id: 'dots',
  label: 'Raised dots',
  contour: DOTS_CONTOUR,
  rowStagger: 0.5,
  bevelFraction: 0.16,
  helixMode: 'twist',
  samplesPerTile: 3,
  slicesPerRow: 2,
  valleyBias: 0.05,
});

registerGripTile({
  id: 'none',
  label: 'None (smooth)',
  contour: null,
  rowStagger: 0,
  bevelFraction: 0.2,
  helixMode: 'none',
  samplesPerTile: 1,
  slicesPerRow: 1,
  valleyBias: 0,
});

/** Looks up a grip tile specification by id, falling back cleanly to `'diamond'`. */
export function getGripTileSpec(id: string): GripTileContourSpec {
  const found = TILE_MAP.get(id) ?? TILE_MAP.get('diamond');
  if (!found) {
    throw new Error(`Grip tile registry is missing "${id}".`);
  }
  return found;
}

/** Lists all registered grip tiles in registration order. */
export function listGripTileSpecs(): readonly GripTileContourSpec[] {
  return [...TILE_MAP.values()];
}

function pointToSegDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const qx = ax + t * dx;
  const qy = ay + t * dy;
  return (px - qx) * (px - qx) + (py - qy) * (py - qy);
}

/** Signed distance (> 0 inside, < 0 outside) to any closed 2D tile polygon. */
export function signedDistanceToTilePolygon(
  px: number,
  py: number,
  poly: readonly Vec2Mm[],
): number {
  const n = poly.length;
  if (n < 3) return -1;
  let inside = false;
  let minSq = Infinity;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const pi = poly[i];
    const pj = poly[j];
    if (!pi || !pj) continue;
    if (pi.y > py !== pj.y > py && px < ((pj.x - pi.x) * (py - pi.y)) / (pj.y - pi.y) + pi.x) {
      inside = !inside;
    }
    const dSq = pointToSegDistSq(px, py, pj.x, pj.y, pi.x, pi.y);
    if (dSq < minSq) minSq = dSq;
  }
  const dist = Math.sqrt(minSq);
  return inside ? dist : -dist;
}

/** Evaluates normalized tile height `[0..1]` in unrolled tile cell `(uCell, vCell)` in `[-0.5, 0.5]^2`. */
export function evaluateTileRelief(
  tile: GripTileContourSpec,
  uCell: number,
  vCell: number,
  rotDeg = 0,
): number {
  const poly = tile.polygon ?? [];
  if (poly.length < 3) return 0;
  let qx = uCell;
  let qy = vCell;
  if (Math.abs(rotDeg) > 1e-4) {
    const rad = (-rotDeg * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    qx = uCell * c - vCell * s;
    qy = uCell * s + vCell * c;
  }
  const sd = signedDistanceToTilePolygon(qx, qy, poly);
  if (sd <= 0) return tile.valleyBias * Math.max(0, 1 + sd * 3);
  const bevel = Math.max(0.04, tile.bevelFraction);
  const plateau = Math.min(1, sd / bevel);
  return tile.valleyBias + (1 - tile.valleyBias) * plateau;
}
