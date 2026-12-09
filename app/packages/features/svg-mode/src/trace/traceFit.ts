import type { Vec2Mm } from '@3da/core';
import {
  TRACE_STRAIGHTEN_TOL_DEG,
  type TraceBadgeMm,
  type TraceFitMode,
  type TracePointPx,
  type TracePolylinePx,
  type TracePrimitiveMm,
} from './traceTypes';

type EdgeSeg = { readonly a: TracePointPx; readonly b: TracePointPx };

const MS_CASES: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  0: [],
  1: [[3, 2]],
  2: [[2, 1]],
  3: [[3, 1]],
  4: [[0, 1]],
  5: [
    [0, 3],
    [2, 1],
  ],
  6: [[0, 2]],
  7: [[0, 3]],
  8: [[0, 3]],
  9: [[0, 2]],
  10: [
    [0, 1],
    [2, 3],
  ],
  11: [[0, 1]],
  12: [[3, 1]],
  13: [[2, 1]],
  14: [[3, 2]],
  15: [],
};

function edgeMidpoint(x: number, y: number, edgeIdx: number): TracePointPx {
  if (edgeIdx === 0) return { x: x + 0.5, y };
  if (edgeIdx === 1) return { x: x + 1, y: y + 0.5 };
  if (edgeIdx === 2) return { x: x + 0.5, y: y + 1 };
  return { x, y: y + 0.5 };
}

function ptKey(p: TracePointPx): string {
  return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
}

function stitchSegments(segments: readonly EdgeSeg[]): TracePolylinePx[] {
  const adj = new Map<string, { pt: TracePointPx; segIdx: number }[]>();
  for (let i = 0; i < segments.length; i += 1) {
    const s = segments[i];
    if (!s) continue;
    const ka = ptKey(s.a);
    const kb = ptKey(s.b);
    if (!adj.has(ka)) adj.set(ka, []);
    if (!adj.has(kb)) adj.set(kb, []);
    adj.get(ka)?.push({ pt: s.b, segIdx: i });
    adj.get(kb)?.push({ pt: s.a, segIdx: i });
  }
  const used = new Uint8Array(segments.length);
  const out: TracePolylinePx[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (!seg || used[i]) continue;
    used[i] = 1;
    const pts: TracePointPx[] = [seg.a, seg.b];
    const startKey = ptKey(seg.a);
    let closed = false;
    for (let guard = 0; guard <= segments.length; guard += 1) {
      const tail = pts[pts.length - 1];
      if (!tail) break;
      const tailKey = ptKey(tail);
      if (tailKey === startKey && pts.length >= 4) {
        closed = true;
        break;
      }
      const next = adj.get(tailKey)?.find((c) => used[c.segIdx] === 0);
      if (!next) break;
      used[next.segIdx] = 1;
      pts.push(next.pt);
    }
    if (closed && pts.length > 3) pts.pop();
    if (pts.length >= 3) out.push({ closed, points: pts });
  }
  return out;
}

/** Extracts smooth contour polylines from a 0/1 mask using Marching Squares. */
export function marchingSquaresContours(
  binary: Uint8Array,
  width: number,
  height: number,
): TracePolylinePx[] {
  const segs: EdgeSeg[] = [];
  const sample = (x: number, y: number): number =>
    x >= 0 && x < width && y >= 0 && y < height ? (binary[y * width + x] ?? 0) : 0;
  for (let y = -1; y < height; y += 1) {
    for (let x = -1; x < width; x += 1) {
      const code =
        (sample(x, y) << 3) |
        (sample(x + 1, y) << 2) |
        (sample(x + 1, y + 1) << 1) |
        sample(x, y + 1);
      const pairs = MS_CASES[code] ?? [];
      for (const [e0, e1] of pairs) {
        segs.push({ a: edgeMidpoint(x, y, e0), b: edgeMidpoint(x, y, e1) });
      }
    }
  }
  return stitchSegments(segs);
}

/** Applies Chaikin corner-cutting smoothing to a polyline. */
export function chaikinSmooth(
  pts: readonly TracePointPx[],
  closed: boolean,
  iterations: number,
): TracePointPx[] {
  let cur = [...pts];
  for (let it = 0; it < iterations; it += 1) {
    if (cur.length < 3) break;
    const next: TracePointPx[] = [];
    const first = cur[0];
    const last = cur[cur.length - 1];
    if (!closed && first) next.push(first);
    const limit = closed ? cur.length : cur.length - 1;
    for (let i = 0; i < limit; i += 1) {
      const a = cur[i];
      const b = cur[(i + 1) % cur.length];
      if (!a || !b) continue;
      next.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y });
      next.push({ x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y });
    }
    if (!closed && last) next.push(last);
    cur = next;
  }
  return cur;
}

function perpDist(p: TracePointPx, a: TracePointPx, b: TracePointPx): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len <= 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / len;
}

function rdpOpen(pts: readonly TracePointPx[], eps: number): TracePointPx[] {
  if (pts.length <= 2) return [...pts];
  let maxDist = 0;
  let splitIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (!first || !last) return [...pts];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const pt = pts[i];
    if (!pt) continue;
    const d = perpDist(pt, first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }
  if (maxDist <= eps) return [first, last];
  const left = rdpOpen(pts.slice(0, splitIdx + 1), eps);
  const right = rdpOpen(pts.slice(splitIdx), eps);
  return [...left.slice(0, -1), ...right];
}

/** Ramer-Douglas-Peucker simplification supporting open and closed polylines. */
export function rdpSimplify(
  pts: readonly TracePointPx[],
  closed: boolean,
  eps: number,
): TracePointPx[] {
  if (pts.length <= 3 || eps <= 0) return [...pts];
  if (!closed) return rdpOpen(pts, eps);
  const first = pts[0];
  if (!first) return [...pts];
  let maxD = -1;
  let farIdx = 1;
  for (let i = 1; i < pts.length; i += 1) {
    const pt = pts[i];
    if (!pt) continue;
    const d = Math.hypot(pt.x - first.x, pt.y - first.y);
    if (d > maxD) {
      maxD = d;
      farIdx = i;
    }
  }
  const h1 = rdpOpen(pts.slice(0, farIdx + 1), eps);
  const h2 = rdpOpen([...pts.slice(farIdx), first], eps);
  const combined = [...h1.slice(0, -1), ...h2.slice(0, -1)];
  return combined.length >= 3 ? combined : [...pts];
}

/** Returns indices of sharp corners whose turning angle exceeds `cornerAngleDeg`. */
export function detectSharpCorners(
  pts: readonly Vec2Mm[],
  closed: boolean,
  cornerAngleDeg: number,
): number[] {
  const n = pts.length;
  if (n < 3) return [];
  const corners: number[] = [];
  const start = closed ? 0 : 1;
  const end = closed ? n : n - 1;
  for (let i = start; i < end; i += 1) {
    const a = pts[(i - 1 + n) % n];
    const b = pts[i];
    const c = pts[(i + 1) % n];
    if (!a || !b || !c) continue;
    const v1x = b.x - a.x;
    const v1y = b.y - a.y;
    const v2x = c.x - b.x;
    const v2y = c.y - b.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-6 || l2 < 1e-6) continue;
    const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
    const turnDeg = (Math.acos(dot) * 180) / Math.PI;
    if (turnDeg >= cornerAngleDeg) corners.push(i);
  }
  return corners;
}

function tryFitCircleMm(pts: readonly Vec2Mm[]): { center: Vec2Mm; radiusMm: number } | null {
  if (pts.length < 8) return null;
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  cx /= pts.length;
  cy /= pts.length;
  let rSum = 0;
  const radii = pts.map((p) => {
    const r = Math.hypot(p.x - cx, p.y - cy);
    rSum += r;
    return r;
  });
  const rMean = rSum / pts.length;
  if (rMean < 0.25) return null;
  const tol = Math.max(0.25, rMean * 0.04);
  if (radii.every((r) => Math.abs(r - rMean) <= tol)) {
    return { center: { x: cx, y: cy }, radiusMm: rMean };
  }
  return null;
}

function tryStraightenLine(
  start: Vec2Mm,
  end: Vec2Mm,
  autoStraighten: boolean,
): { end: Vec2Mm; constraint?: 'horizontal' | 'vertical' | undefined } {
  if (!autoStraighten) return { end };
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.05) return { end };
  const tolRad = (TRACE_STRAIGHTEN_TOL_DEG * Math.PI) / 180;
  const angleToH = Math.atan2(Math.abs(dy), Math.abs(dx));
  if (angleToH <= tolRad) {
    return { end: { x: end.x, y: start.y }, constraint: 'horizontal' };
  }
  const angleToV = Math.atan2(Math.abs(dx), Math.abs(dy));
  if (angleToV <= tolRad) {
    return { end: { x: start.x, y: end.y }, constraint: 'vertical' };
  }
  return { end };
}

function spanMaxDeviation(span: readonly Vec2Mm[]): number {
  const a = span[0];
  const b = span[span.length - 1];
  if (!a || !b) return 0;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return 0;
  let maxD = 0;
  for (let i = 1; i < span.length - 1; i += 1) {
    const pt = span[i];
    if (!pt) continue;
    const d = Math.abs((pt.x - a.x) * dy - (pt.y - a.y) * dx) / len;
    if (d > maxD) maxD = d;
  }
  return maxD;
}

function fitSpan(
  span: readonly Vec2Mm[],
  fitTo: TraceFitMode,
  autoStraighten: boolean,
  primitives: TracePrimitiveMm[],
  hvBadges: TraceBadgeMm[],
): void {
  const first = span[0];
  const last = span[span.length - 1];
  if (!first || !last || span.length < 2) return;
  if (span.length === 2 || (fitTo === 'lines-arcs' && spanMaxDeviation(span) <= 0.15)) {
    const straightened = tryStraightenLine(first, last, autoStraighten);
    primitives.push({
      kind: 'line',
      start: first,
      end: straightened.end,
      straightenConstraint: straightened.constraint,
    });
    if (straightened.constraint) {
      hvBadges.push({
        xMm: (first.x + straightened.end.x) / 2,
        yMm: (first.y + straightened.end.y) / 2,
        kind: straightened.constraint === 'horizontal' ? 'H' : 'V',
      });
    }
    return;
  }
  if (fitTo === 'lines-arcs') {
    const mid = span[Math.floor(span.length / 2)];
    if (mid) {
      const cross = (mid.x - first.x) * (last.y - first.y) - (mid.y - first.y) * (last.x - first.x);
      if (Math.abs(cross) > 1e-3 && span.length >= 3) {
        primitives.push({ kind: 'arc', start: first, mid, end: last });
        return;
      }
    }
  }
  primitives.push({ kind: 'spline', controlPoints: span, closed: false });
}

function splitSpans(
  pts: readonly Vec2Mm[],
  closed: boolean,
  corners: readonly number[],
): Vec2Mm[][] {
  if (corners.length === 0) {
    const first = pts[0];
    return [[...pts, ...(closed && first ? [first] : [])]];
  }
  const sorted = [...new Set(corners)].sort((a, b) => a - b);
  if (!closed) {
    const spans: Vec2Mm[][] = [];
    let prev = 0;
    for (const c of sorted) {
      if (c > prev) spans.push(pts.slice(prev, c + 1));
      prev = c;
    }
    if (prev < pts.length - 1) spans.push(pts.slice(prev));
    return spans;
  }
  const spans: Vec2Mm[][] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const from = sorted[i];
    const to = sorted[(i + 1) % sorted.length];
    if (from === undefined || to === undefined) continue;
    const seg: Vec2Mm[] = [];
    let idx = from;
    for (let step = 0; step <= pts.length; step += 1) {
      const pt = pts[idx];
      if (pt) seg.push(pt);
      if (idx === to && seg.length > 1) break;
      idx = (idx + 1) % pts.length;
    }
    spans.push(seg);
  }
  return spans;
}

function joinStraightenedCorner(
  a: TracePrimitiveMm,
  b: TracePrimitiveMm,
): { readonly a: TracePrimitiveMm; readonly b: TracePrimitiveMm } {
  if (a.kind !== 'line' || b.kind !== 'line') return { a, b };
  const ac = a.straightenConstraint;
  const bc = b.straightenConstraint;
  if (ac && bc && ac !== bc) {
    const joinPt: Vec2Mm =
      ac === 'horizontal' ? { x: b.start.x, y: a.start.y } : { x: a.start.x, y: b.start.y };
    if (Math.hypot(a.end.x - joinPt.x, a.end.y - joinPt.y) <= 5) {
      return { a: { ...a, end: joinPt }, b: { ...b, start: joinPt } };
    }
    return { a, b };
  }
  if (ac && !bc && Math.hypot(a.end.x - b.start.x, a.end.y - b.start.y) <= 5) {
    return { a, b: { ...b, start: a.end } };
  }
  if (!ac && bc && Math.hypot(a.end.x - b.start.x, a.end.y - b.start.y) <= 5) {
    return { a: { ...a, end: b.start }, b };
  }
  return { a, b };
}

function reconnectPrimitives(primitives: TracePrimitiveMm[], closed: boolean): void {
  const n = primitives.length;
  if (n < 2) return;
  const limit = closed ? n : n - 1;
  for (let i = 0; i < limit; i += 1) {
    const nextIdx = (i + 1) % n;
    const a = primitives[i];
    const b = primitives[nextIdx];
    if (!a || !b) continue;
    const joined = joinStraightenedCorner(a, b);
    primitives[i] = joined.a;
    primitives[nextIdx] = joined.b;
  }
}

/** Converts a simplified 2D polyline (mm) into fitted lines, arcs, circles, or splines. */
export function fitPolylineToPrimitives(
  ptsMm: readonly Vec2Mm[],
  closed: boolean,
  fitTo: TraceFitMode,
  cornerAngleDeg: number,
  autoStraighten: boolean,
): {
  readonly primitives: readonly TracePrimitiveMm[];
  readonly cornerNodesMm: readonly Vec2Mm[];
  readonly hvBadgesMm: readonly TraceBadgeMm[];
} {
  if (ptsMm.length < 2) return { primitives: [], cornerNodesMm: [], hvBadgesMm: [] };
  if (closed && fitTo === 'lines-arcs') {
    const circle = tryFitCircleMm(ptsMm);
    if (circle) {
      return {
        primitives: [{ kind: 'circle', center: circle.center, radiusMm: circle.radiusMm }],
        cornerNodesMm: [],
        hvBadgesMm: [],
      };
    }
  }
  const corners = detectSharpCorners(ptsMm, closed, cornerAngleDeg);
  if (closed && fitTo === 'free-curves' && corners.length === 0) {
    return {
      primitives: [{ kind: 'spline', controlPoints: ptsMm, closed: true }],
      cornerNodesMm: [],
      hvBadgesMm: [],
    };
  }
  const spans = splitSpans(ptsMm, closed, corners);
  const primitives: TracePrimitiveMm[] = [];
  const hvBadgesMm: TraceBadgeMm[] = [];
  for (const span of spans) {
    fitSpan(span, fitTo, autoStraighten, primitives, hvBadgesMm);
  }
  if (autoStraighten) reconnectPrimitives(primitives, closed);
  const cornerNodesMm = corners.map((i) => ptsMm[i]).filter((pt): pt is Vec2Mm => pt !== undefined);
  return {
    primitives,
    cornerNodesMm,
    hvBadgesMm,
  };
}
