import { applyParallaxScale, type Point2 } from '../../photo-calibration/src/index';
import type { PhotoTracePathKind, PhotoTracePathMm, PhotoTracePrimitive } from './photoTraceTypes';

type CircleFit = {
  readonly center: Point2;
  readonly radiusMm: number;
  readonly maxErrMm: number;
};

function solve3x3(
  m: readonly number[],
  b: readonly number[],
): readonly [number, number, number] | null {
  const a = [...m];
  const r = [...b];
  for (let col = 0; col < 3; col += 1) {
    let piv = col;
    for (let row = col + 1; row < 3; row += 1) {
      if (Math.abs(a[row * 3 + col] ?? 0) > Math.abs(a[piv * 3 + col] ?? 0)) piv = row;
    }
    const pv = a[piv * 3 + col] ?? 0;
    if (Math.abs(pv) < 1e-10) return null;
    if (piv !== col) {
      for (let k = col; k < 3; k += 1) {
        const tmp = a[col * 3 + k] ?? 0;
        a[col * 3 + k] = a[piv * 3 + k] ?? 0;
        a[piv * 3 + k] = tmp;
      }
      const rt = r[col] ?? 0;
      r[col] = r[piv] ?? 0;
      r[piv] = rt;
    }
    const diag = a[col * 3 + col] ?? 1;
    for (let k = col; k < 3; k += 1) a[col * 3 + k] = (a[col * 3 + k] ?? 0) / diag;
    r[col] = (r[col] ?? 0) / diag;
    for (let row = 0; row < 3; row += 1) {
      if (row === col) continue;
      const f = a[row * 3 + col] ?? 0;
      for (let k = col; k < 3; k += 1) {
        a[row * 3 + k] = (a[row * 3 + k] ?? 0) - f * (a[col * 3 + k] ?? 0);
      }
      r[row] = (r[row] ?? 0) - f * (r[col] ?? 0);
    }
  }
  return [r[0] ?? 0, r[1] ?? 0, r[2] ?? 0];
}

/** Algebraic Kasa circle fit centered around sample centroid for numerical stability. */
function fitCircleLeastSquares(pts: readonly Point2[]): CircleFit | null {
  if (pts.length < 3) return null;
  let mx = 0;
  let my = 0;
  for (const p of pts) {
    mx += p.x;
    my += p.y;
  }
  mx /= pts.length;
  my /= pts.length;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  let sx = 0;
  let sy = 0;
  let sxr = 0;
  let syr = 0;
  let sr = 0;
  for (const p of pts) {
    const x = p.x - mx;
    const y = p.y - my;
    const r2 = x * x + y * y;
    sxx += x * x;
    syy += y * y;
    sxy += x * y;
    sx += x;
    sy += y;
    sxr += x * r2;
    syr += y * r2;
    sr += r2;
  }
  const sol = solve3x3([sxx, sxy, sx, sxy, syy, sy, sx, sy, pts.length], [sxr, syr, sr]);
  if (!sol) return null;
  const cxLocal = sol[0] * 0.5;
  const cyLocal = sol[1] * 0.5;
  const radSq = sol[2] + cxLocal * cxLocal + cyLocal * cyLocal;
  if (!(radSq > 0) || !Number.isFinite(radSq)) return null;
  const radiusMm = Math.sqrt(radSq);
  const center = { x: mx + cxLocal, y: my + cyLocal };
  let maxErrMm = 0;
  for (const p of pts) {
    const err = Math.abs(Math.hypot(p.x - center.x, p.y - center.y) - radiusMm);
    if (err > maxErrMm) maxErrMm = err;
  }
  return { center, radiusMm, maxErrMm };
}

function pointLineDist(p: Point2, a: Point2, b: Point2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function maxChordDeviation(pts: readonly Point2[]): {
  readonly maxDev: number;
  readonly maxIdx: number;
} {
  const a = pts[0];
  const b = pts[pts.length - 1];
  if (!a || !b) return { maxDev: 0, maxIdx: 0 };
  let maxDev = 0;
  let maxIdx = 0;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const p = pts[i];
    if (!p) continue;
    const d = pointLineDist(p, a, b);
    if (d > maxDev) {
      maxDev = d;
      maxIdx = i;
    }
  }
  return { maxDev, maxIdx };
}

function normalizeSignedAngle(a: number): number {
  let v = a;
  while (v > Math.PI) v -= Math.PI * 2;
  while (v < -Math.PI) v += Math.PI * 2;
  return v;
}

function tryFitClosedCircle(
  pts: readonly Point2[],
  pathKind: PhotoTracePathKind,
  toleranceMm: number,
): PhotoTracePrimitive | null {
  if (pts.length < 8) return null;
  const fit = fitCircleLeastSquares(pts);
  if (!fit || fit.radiusMm < 0.75 || fit.radiusMm > 5000) return null;
  const maxAllowed = Math.max(toleranceMm * 1.15, fit.radiusMm * 0.045);
  if (fit.maxErrMm > maxAllowed) return null;

  let octants = 0;
  for (const p of pts) {
    const ang = Math.atan2(p.y - fit.center.y, p.x - fit.center.x);
    const bin = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 8) & 7;
    octants |= 1 << bin;
  }
  let covered = 0;
  for (let b = 0; b < 8; b += 1) if ((octants & (1 << b)) !== 0) covered += 1;
  if (covered < 7) return null;

  return { kind: 'circle', pathKind, center: fit.center, radiusMm: fit.radiusMm };
}

function tryFitSpanArc(
  pts: readonly Point2[],
  pathKind: PhotoTracePathKind,
  toleranceMm: number,
): PhotoTracePrimitive | null {
  if (pts.length < 4) return null;
  const start = pts[0];
  const end = pts[pts.length - 1];
  if (!start || !end) return null;
  const chord = Math.hypot(end.x - start.x, end.y - start.y);
  if (chord < 0.8) return null;
  if (maxChordDeviation(pts).maxDev <= toleranceMm) return null;

  const fit = fitCircleLeastSquares(pts);
  if (!fit || fit.radiusMm < 0.75 || fit.radiusMm > 3000) return null;
  if (fit.maxErrMm > toleranceMm * 1.1) return null;

  let sweepRad = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const prev = pts[i - 1];
    const cur = pts[i];
    if (!prev || !cur) continue;
    const a0 = Math.atan2(prev.y - fit.center.y, prev.x - fit.center.x);
    const a1 = Math.atan2(cur.y - fit.center.y, cur.x - fit.center.x);
    const da = normalizeSignedAngle(a1 - a0);
    if (sweepRad !== 0 && da !== 0 && Math.sign(da) !== Math.sign(sweepRad) && Math.abs(da) > 0.2) {
      return null;
    }
    sweepRad += da;
  }
  const absSweep = Math.abs(sweepRad);
  if (absSweep < 0.25 || absSweep > Math.PI * 1.85) return null;

  const aStart = Math.atan2(start.y - fit.center.y, start.x - fit.center.x);
  const aMid = aStart + sweepRad * 0.5;
  const mid = {
    x: fit.center.x + Math.cos(aMid) * fit.radiusMm,
    y: fit.center.y + Math.sin(aMid) * fit.radiusMm,
  };
  return {
    kind: 'arc',
    pathKind,
    start,
    mid,
    end,
    center: fit.center,
    radiusMm: fit.radiusMm,
    sweepRad,
  };
}

function splitLoopIntoFeatureSpans(pts: readonly Point2[], toleranceMm: number): Point2[][] {
  if (pts.length < 3) return [];
  const cuts = new Set<number>();
  const n = pts.length;
  const sharpCos = Math.cos((36 * Math.PI) / 180);
  const tangentTurnCos = Math.cos((6 * Math.PI) / 180);
  const longEdgeMm = Math.max(2.5, toleranceMm * 5);

  for (let i = 0; i < n; i += 1) {
    const prev = pts[(i - 1 + n) % n];
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    if (!prev || !cur || !next) continue;
    const v1x = cur.x - prev.x;
    const v1y = cur.y - prev.y;
    const v2x = next.x - cur.x;
    const v2y = next.y - cur.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 0.25 || l2 < 0.25) continue;
    const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
    if (dot < sharpCos || ((l1 >= longEdgeMm || l2 >= longEdgeMm) && dot < tangentTurnCos)) {
      cuts.add(i);
    }
  }
  const corners = [...cuts].sort((a, b) => a - b);
  if (corners.length === 0) return [[...pts, pts[0] as Point2]];
  const spans: Point2[][] = [];
  for (let k = 0; k < corners.length; k += 1) {
    const i0 = corners[k] ?? 0;
    const i1 = corners[(k + 1) % corners.length] ?? 0;
    const span: Point2[] = [];
    let idx = i0;
    for (let guard = 0; guard <= n; guard += 1) {
      const p = pts[idx];
      if (p) span.push(p);
      if (idx === i1 && span.length >= 2) break;
      idx = (idx + 1) % n;
    }
    if (span.length >= 2) spans.push(span);
  }
  return spans;
}

function fitSpanRecursive(
  pts: readonly Point2[],
  pathKind: PhotoTracePathKind,
  toleranceMm: number,
  depth = 0,
): PhotoTracePrimitive[] {
  if (pts.length < 2) return [];
  const a = pts[0];
  const b = pts[pts.length - 1];
  if (!a || !b) return [];
  if (pts.length === 2 || maxChordDeviation(pts).maxDev <= toleranceMm) {
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.05) return [];
    return [{ kind: 'line', pathKind, a, b }];
  }
  const arc = tryFitSpanArc(pts, pathKind, toleranceMm);
  if (arc) return [arc];

  if (depth >= 4 || pts.length <= 7) {
    return [{ kind: 'spline', pathKind, controlPoints: pts, closed: false }];
  }

  // Split at the farthest point from chord when a span mixes lines/arcs/inflections, and fall
  // back to a smooth through-point spline when both halves are short curves.
  const { maxIdx } = maxChordDeviation(pts);
  if (maxIdx <= 0 || maxIdx >= pts.length - 1) {
    return [{ kind: 'spline', pathKind, controlPoints: pts, closed: false }];
  }
  const left = fitSpanRecursive(pts.slice(0, maxIdx + 1), pathKind, toleranceMm, depth + 1);
  const right = fitSpanRecursive(pts.slice(maxIdx), pathKind, toleranceMm, depth + 1);
  const merged = [...left, ...right];
  if (merged.length >= 2 && merged.every((p) => p.kind === 'spline')) {
    return [{ kind: 'spline', pathKind, controlPoints: pts, closed: false }];
  }
  return merged;
}

/**
 * Fits CAD primitives (`circle`, `arc`, `line`, `spline`) from extracted `PhotoTracePathMm`
 * paths within `toleranceMm` so Draw exports produce true circles/arcs rather than dense lines.
 */
export function fitPhotoTracePrimitives(
  paths: readonly PhotoTracePathMm[],
  toleranceMm: number,
): PhotoTracePrimitive[] {
  const out: PhotoTracePrimitive[] = [];
  const tol = Math.max(0.05, toleranceMm);
  for (const path of paths) {
    if (path.pointsMm.length < 2) continue;
    if (path.closed) {
      const circle = tryFitClosedCircle(path.pointsMm, path.kind, tol);
      if (circle) {
        out.push(circle);
        continue;
      }
      for (const span of splitLoopIntoFeatureSpans(path.pointsMm, tol)) {
        out.push(...fitSpanRecursive(span, path.kind, tol));
      }
    } else {
      out.push(...fitSpanRecursive(path.pointsMm, path.kind, tol));
    }
  }
  return out;
}

/** Applies radial parallax Z-offset compensation to a `PhotoTracePathMm` list & primitive set. */
export function applyParallaxCompensation(
  widthMm: number,
  heightMm: number,
  paths: readonly PhotoTracePathMm[],
  primitives: readonly PhotoTracePrimitive[],
  zOffsetMm: number,
  cameraHeightMm: number,
): {
  readonly paths: readonly PhotoTracePathMm[];
  readonly primitives: readonly PhotoTracePrimitive[];
  readonly scale: number;
} {
  if (!Number.isFinite(zOffsetMm) || !Number.isFinite(cameraHeightMm) || zOffsetMm === 0) {
    return { paths, primitives, scale: 1 };
  }
  if (cameraHeightMm <= Math.abs(zOffsetMm)) return { paths, primitives, scale: 1 };
  const principal = { x: widthMm / 2, y: heightMm / 2 };
  const scale = (cameraHeightMm - zOffsetMm) / cameraHeightMm;
  const mapPt = (pt: Point2): Point2 =>
    applyParallaxScale(pt, principal, zOffsetMm, cameraHeightMm);

  const nextPaths: PhotoTracePathMm[] = paths.map((p) => {
    const pointsMm = p.pointsMm.map(mapPt);
    const sketchPointsMm = pointsMm.map((pt) => ({
      x: pt.x - widthMm / 2,
      y: heightMm / 2 - pt.y,
    }));
    return { ...p, pointsMm, sketchPointsMm };
  });

  const nextPrimitives: PhotoTracePrimitive[] = primitives.map((prim) => {
    if (prim.kind === 'line') return { ...prim, a: mapPt(prim.a), b: mapPt(prim.b) };
    if (prim.kind === 'circle') {
      return { ...prim, center: mapPt(prim.center), radiusMm: prim.radiusMm * scale };
    }
    if (prim.kind === 'arc') {
      return {
        ...prim,
        start: mapPt(prim.start),
        mid: mapPt(prim.mid),
        end: mapPt(prim.end),
        center: mapPt(prim.center),
        radiusMm: prim.radiusMm * scale,
      };
    }
    return { ...prim, controlPoints: prim.controlPoints.map(mapPt) };
  });
  return { paths: nextPaths, primitives: nextPrimitives, scale };
}
