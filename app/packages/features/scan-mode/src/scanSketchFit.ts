import type { Vec2Mm } from '@3da/core';
import { fitCircle2D } from './scanPrimitivesMath';
import { douglasPeucker } from './scanSliceMath';

export { buildFittedSketchCommands } from './scanSketchFitCommands';

export type FittedLineSegment = {
  readonly kind: 'line';
  readonly a: Vec2Mm;
  readonly b: Vec2Mm;
  readonly rmsErrorMm: number;
};

export type FittedArcSegment = {
  readonly kind: 'arc';
  readonly start: Vec2Mm;
  readonly mid: Vec2Mm;
  readonly end: Vec2Mm;
  readonly center: Vec2Mm;
  readonly radiusMm: number;
  readonly rmsErrorMm: number;
};

export type FittedCircleSegment = {
  readonly kind: 'circle';
  readonly center: Vec2Mm;
  readonly radiusMm: number;
  readonly rmsErrorMm: number;
};

export type FittedSplineSegment = {
  readonly kind: 'spline';
  readonly controlPoints: readonly Vec2Mm[];
  readonly closed: boolean;
  readonly rmsErrorMm: number;
};

export type FittedCurveSegment =
  FittedLineSegment | FittedArcSegment | FittedCircleSegment | FittedSplineSegment;

export type FittedConstraintHint = {
  readonly kind: 'horizontal' | 'vertical' | 'tangent' | 'concentric' | 'coincident';
  readonly segIndices: readonly number[];
};

export type FittedDimensionHint = {
  readonly kind: 'length' | 'diameter' | 'radius';
  readonly segIndex: number;
  readonly value: number;
};

export type Fitted2DSketchResult = {
  readonly segments: readonly FittedCurveSegment[];
  readonly constraintHints: readonly FittedConstraintHint[];
  readonly dimensionHints: readonly FittedDimensionHint[];
  readonly counts: {
    readonly circles: number;
    readonly lines: number;
    readonly arcs: number;
    readonly splines: number;
    readonly constraints: number;
    readonly dimensions: number;
  };
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
};

export type SketchFitOptions = {
  readonly toleranceMm?: number | undefined;
  readonly cornerAngleDeg?: number | undefined;
};

function pointToLineDist(p: Vec2Mm, a: Vec2Mm, b: Vec2Mm): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / len;
}

function fitLineToPoints(pts: readonly Vec2Mm[]): FittedLineSegment {
  const first = pts[0] ?? { x: 0, y: 0 };
  const last = pts[pts.length - 1] ?? first;
  let sumSq = 0;
  for (const p of pts) {
    const d = pointToLineDist(p, first, last);
    sumSq += d * d;
  }
  return {
    kind: 'line',
    a: first,
    b: last,
    rmsErrorMm: Math.sqrt(sumSq / Math.max(1, pts.length)),
  };
}

function fitArcToPoints(pts: readonly Vec2Mm[], tol: number): FittedArcSegment | null {
  if (pts.length < 4) return null;
  const fit = fitCircle2D(pts);
  if (!fit || fit.rmsErrorMm > tol * 1.4 || fit.maxErrorMm > tol * 2.5) return null;
  const first = pts[0];
  const mid = pts[Math.floor(pts.length / 2)];
  const last = pts[pts.length - 1];
  if (!first || !mid || !last) return null;
  const chord = Math.hypot(last.x - first.x, last.y - first.y);
  if (chord < 1e-4 || pointToLineDist(mid, first, last) < Math.max(tol * 0.8, chord * 0.02)) {
    return null;
  }
  return {
    kind: 'arc',
    start: first,
    mid,
    end: last,
    center: fit.center,
    radiusMm: fit.radiusMm,
    rmsErrorMm: fit.rmsErrorMm,
  };
}

function splitAtCorners(pts: readonly Vec2Mm[], cornerDeg: number): readonly (readonly Vec2Mm[])[] {
  if (pts.length < 5) return [pts];
  const cosThresh = Math.cos((cornerDeg * Math.PI) / 180);
  const splits: number[] = [0];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const next = pts[i + 1];
    if (!prev || !cur || !next) continue;
    const v1x = cur.x - prev.x;
    const v1y = cur.y - prev.y;
    const v2x = next.x - cur.x;
    const v2y = next.y - cur.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-5 || l2 < 1e-5) continue;
    if ((v1x * v2x + v1y * v2y) / (l1 * l2) < cosThresh) splits.push(i);
  }
  splits.push(pts.length - 1);
  const chunks: Vec2Mm[][] = [];
  for (let i = 0; i < splits.length - 1; i += 1) {
    const a = splits[i] ?? 0;
    const b = splits[i + 1] ?? pts.length - 1;
    if (b > a) chunks.push(pts.slice(a, b + 1));
  }
  return chunks.length > 0 ? chunks : [pts];
}

function hasGoodAngularCoverage(pts: readonly Vec2Mm[], center: Vec2Mm): boolean {
  const bins = new Uint8Array(12);
  let hit = 0;
  for (const p of pts) {
    const ang = Math.atan2(p.y - center.y, p.x - center.x) + Math.PI;
    const b = Math.min(11, Math.max(0, Math.floor((ang / (Math.PI * 2)) * 12)));
    if ((bins[b] ?? 0) === 0) {
      bins[b] = 1;
      hit += 1;
    }
  }
  return hit >= 8;
}

function simplifyContourForFit(
  pts: readonly Vec2Mm[],
  closed: boolean,
  tol: number,
): readonly Vec2Mm[] {
  if (!closed) return douglasPeucker(pts, tol);
  const first = pts[0];
  if (!first || pts.length <= 4) return pts;
  let farIdx = 1;
  let farSq = -1;
  for (let i = 1; i < pts.length; i += 1) {
    const p = pts[i];
    if (!p) continue;
    const dSq = (p.x - first.x) ** 2 + (p.y - first.y) ** 2;
    if (dSq > farSq) {
      farSq = dSq;
      farIdx = i;
    }
  }
  const left = douglasPeucker(pts.slice(0, farIdx + 1), tol);
  const right = douglasPeucker([...pts.slice(farIdx), first], tol);
  return [...left.slice(0, -1), ...right];
}

function fitSingleContour(
  pts: readonly Vec2Mm[],
  closed: boolean,
  tol: number,
  cornerDeg: number,
): readonly FittedCurveSegment[] {
  if (pts.length < 2) return [];
  if (closed && pts.length >= 8) {
    const circle = fitCircle2D(pts);
    if (
      circle &&
      circle.radiusMm > 0.1 &&
      circle.rmsErrorMm <= Math.max(tol * 1.5, circle.radiusMm * 0.025) &&
      circle.maxErrorMm <= Math.max(tol * 3, circle.radiusMm * 0.05) &&
      hasGoodAngularCoverage(pts, circle.center)
    ) {
      return [
        {
          kind: 'circle',
          center: circle.center,
          radiusMm: circle.radiusMm,
          rmsErrorMm: circle.rmsErrorMm,
        },
      ];
    }
  }
  const simplified = simplifyContourForFit(pts, closed, tol * 0.5);
  const chunks = splitAtCorners(simplified, cornerDeg);
  const out: FittedCurveSegment[] = [];
  for (const chunk of chunks) {
    if (chunk.length < 2) continue;
    const line = fitLineToPoints(chunk);
    if (line.rmsErrorMm <= tol) {
      out.push(line);
      continue;
    }
    const arc = fitArcToPoints(chunk, tol);
    if (arc) {
      out.push(arc);
      continue;
    }
    const ctrl = douglasPeucker(chunk, tol * 0.6);
    out.push({
      kind: 'spline',
      controlPoints: ctrl.length >= 3 ? ctrl : chunk,
      closed: false,
      rmsErrorMm: tol * 0.5,
    });
  }
  return out;
}

function detectHints(segments: readonly FittedCurveSegment[]): {
  readonly constraintHints: readonly FittedConstraintHint[];
  readonly dimensionHints: readonly FittedDimensionHint[];
} {
  const constraintHints: FittedConstraintHint[] = [];
  const dimensionHints: FittedDimensionHint[] = [];
  const circles: { idx: number; center: Vec2Mm }[] = [];
  segments.forEach((seg, idx) => {
    if (seg.kind === 'line') {
      const dx = seg.b.x - seg.a.x;
      const dy = seg.b.y - seg.a.y;
      const len = Math.hypot(dx, dy);
      if (len > 0.1) {
        if (Math.abs(dy) / len < 0.035) {
          constraintHints.push({ kind: 'horizontal', segIndices: [idx] });
        } else if (Math.abs(dx) / len < 0.035) {
          constraintHints.push({ kind: 'vertical', segIndices: [idx] });
        }
        dimensionHints.push({ kind: 'length', segIndex: idx, value: len });
      }
    } else if (seg.kind === 'circle') {
      circles.push({ idx, center: seg.center });
      dimensionHints.push({ kind: 'diameter', segIndex: idx, value: seg.radiusMm * 2 });
    } else if (seg.kind === 'arc') {
      dimensionHints.push({ kind: 'radius', segIndex: idx, value: seg.radiusMm });
    }
  });
  for (let i = 0; i < circles.length; i += 1) {
    for (let j = i + 1; j < circles.length; j += 1) {
      const a = circles[i];
      const b = circles[j];
      if (a && b && Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y) < 0.5) {
        constraintHints.push({ kind: 'concentric', segIndices: [a.idx, b.idx] });
      }
    }
  }
  return { constraintHints, dimensionHints };
}

/** Fits section closed loops and open chains into editable lines, arcs, circles, and splines. */
export function fitSectionContoursToPrimitives(
  loops2D: readonly (readonly Vec2Mm[])[],
  openChains2D: readonly (readonly Vec2Mm[])[] = [],
  opts?: SketchFitOptions,
): Fitted2DSketchResult {
  const tol = opts?.toleranceMm ?? 0.2;
  const cornerDeg = opts?.cornerAngleDeg ?? 35;
  const segments: FittedCurveSegment[] = [];
  for (const loop of loops2D) segments.push(...fitSingleContour(loop, true, tol, cornerDeg));
  for (const chain of openChains2D)
    segments.push(...fitSingleContour(chain, false, tol, cornerDeg));
  const { constraintHints, dimensionHints } = detectHints(segments);
  let sumSq = 0;
  let maxErr = 0;
  let circles = 0;
  let lines = 0;
  let arcs = 0;
  let splines = 0;
  for (const s of segments) {
    sumSq += s.rmsErrorMm * s.rmsErrorMm;
    if (s.rmsErrorMm > maxErr) maxErr = s.rmsErrorMm;
    if (s.kind === 'circle') circles += 1;
    else if (s.kind === 'line') lines += 1;
    else if (s.kind === 'arc') arcs += 1;
    else splines += 1;
  }
  return {
    segments,
    constraintHints,
    dimensionHints,
    counts: {
      circles,
      lines,
      arcs,
      splines,
      constraints: constraintHints.length,
      dimensions: dimensionHints.length,
    },
    rmsErrorMm: segments.length > 0 ? Math.sqrt(sumSq / segments.length) : 0,
    maxErrorMm: maxErr,
  };
}
