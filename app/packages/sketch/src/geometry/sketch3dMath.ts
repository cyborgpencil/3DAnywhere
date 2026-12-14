import type {
  NodeId,
  SketchEntity,
  SketchNode,
  SketchPointEntity,
  SplineCurveMode,
  Vec2Mm,
  Vec3,
  Vec3Mm,
} from '@3da/core';
import type { ProfileSegmentMm } from '../loops/profileSegments';
import { roundCoordMm } from './primitives';

const EPS_LEN = 1e-6;
const COPLANAR_TOL_MM = 0.05;
const VERTEX_MERGE_TOL_MM = 1e-3;

export type PlaneFrame3D = {
  readonly origin: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
};

export type FittedPlane3D = PlaneFrame3D & {
  readonly maxDeviationMm: number;
  readonly isPlanar: boolean;
};

export type ThreePointArc3DGeometry = {
  readonly centerMm: Vec3Mm;
  readonly radiusMm: number;
  readonly normal: Vec3;
  readonly uAxis: Vec3;
  readonly vAxis: Vec3;
  readonly sweepRad: number;
  readonly isCollinear: boolean;
};

export type CurveSegment3D =
  | { readonly kind: 'line'; readonly startMm: Vec3Mm; readonly endMm: Vec3Mm }
  | {
      readonly kind: 'arc3';
      readonly startMm: Vec3Mm;
      readonly midMm: Vec3Mm;
      readonly endMm: Vec3Mm;
    }
  | {
      readonly kind: 'spline';
      readonly pointsMm: readonly Vec3Mm[];
      readonly mode: SplineCurveMode;
    };

export type ExtractedCurve3D = {
  readonly id: string;
  readonly closed: boolean;
  readonly segments: readonly CurveSegment3D[];
};

export type ExtractedCoplanarProfile3D = {
  readonly id: string;
  readonly frame: PlaneFrame3D;
  readonly pointsMm: readonly Vec2Mm[];
  readonly startMm: Vec2Mm;
  readonly segmentsMm: readonly ProfileSegmentMm[];
  readonly boundsMm: {
    readonly minX: number;
    readonly minY: number;
    readonly maxX: number;
    readonly maxY: number;
  };
  readonly areaMm2: number;
};

export type Extracted3DSketchGeometry = {
  readonly coplanarProfiles: readonly ExtractedCoplanarProfile3D[];
  readonly curves3d: readonly ExtractedCurve3D[];
};

/** Returns 3D coordinates of a sketch point (zMm defaults to 0). */
export function getSketchPoint3D(entity: SketchPointEntity): Vec3Mm {
  return { x: entity.xMm, y: entity.yMm, z: entity.zMm ?? 0 };
}

export function distance3DMm(a: Vec3Mm, b: Vec3Mm): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

function sub3(a: Vec3Mm, b: Vec3Mm): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function add3(a: Vec3Mm, b: Vec3): Vec3Mm {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function scaleVec3(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-12) return { x: 0, y: 0, z: 1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/** Exact circumcenter, plane basis, and sweep angle for a 3-point 3D arc (`start -> mid -> end`). */
export function computeThreePointArc3D(
  start: Vec3Mm,
  mid: Vec3Mm,
  end: Vec3Mm,
): ThreePointArc3DGeometry {
  const a = sub3(mid, start);
  const b = sub3(end, start);
  const crossAB = crossVec3(a, b);
  const crossLen2 = dotVec3(crossAB, crossAB);
  if (crossLen2 < 1e-10) {
    return {
      centerMm: {
        x: (start.x + end.x) / 2,
        y: (start.y + end.y) / 2,
        z: (start.z + end.z) / 2,
      },
      radiusMm: 0,
      normal: { x: 0, y: 0, z: 1 },
      uAxis: { x: 1, y: 0, z: 0 },
      vAxis: { x: 0, y: 1, z: 0 },
      sweepRad: 0,
      isCollinear: true,
    };
  }
  const a2 = dotVec3(a, a);
  const b2 = dotVec3(b, b);
  const term1 = scaleVec3(crossVec3(crossAB, a), b2);
  const term2 = scaleVec3(crossVec3(b, crossAB), a2);
  const relCenter = scaleVec3(add3(term1, term2), 1 / (2 * crossLen2));
  const centerMm = add3(start, relCenter);
  const radiusMm = Math.hypot(relCenter.x, relCenter.y, relCenter.z);
  const normal = normalizeVec3(crossAB);
  const uAxis = normalizeVec3(sub3(start, centerMm));
  const vAxis = normalizeVec3(crossVec3(normal, uAxis));
  const angEndRaw = Math.atan2(
    dotVec3(sub3(end, centerMm), vAxis),
    dotVec3(sub3(end, centerMm), uAxis),
  );
  const angMidRaw = Math.atan2(
    dotVec3(sub3(mid, centerMm), vAxis),
    dotVec3(sub3(mid, centerMm), uAxis),
  );
  const angEnd = angEndRaw <= 0 ? angEndRaw + Math.PI * 2 : angEndRaw;
  const angMid = angMidRaw <= 0 ? angMidRaw + Math.PI * 2 : angMidRaw;
  const sweepRad = angMid <= angEnd ? angEnd : angEnd - Math.PI * 2;
  return { centerMm, radiusMm, normal, uAxis, vAxis, sweepRad, isCollinear: false };
}

/** Samples points along a 3-point 3D arc from `start` through `mid` to `end`. */
export function sampleArc3DPoints(start: Vec3Mm, mid: Vec3Mm, end: Vec3Mm, steps = 24): Vec3Mm[] {
  const geom = computeThreePointArc3D(start, mid, end);
  if (geom.isCollinear || geom.radiusMm <= EPS_LEN) return [start, end];
  const count = Math.max(4, Math.ceil((Math.abs(geom.sweepRad) / (Math.PI * 2)) * steps));
  const out: Vec3Mm[] = [];
  for (let i = 0; i <= count; i += 1) {
    const t = (geom.sweepRad * i) / count;
    const c = Math.cos(t) * geom.radiusMm;
    const s = Math.sin(t) * geom.radiusMm;
    out.push({
      x: roundCoordMm(geom.centerMm.x + geom.uAxis.x * c + geom.vAxis.x * s),
      y: roundCoordMm(geom.centerMm.y + geom.uAxis.y * c + geom.vAxis.y * s),
      z: roundCoordMm(geom.centerMm.z + geom.uAxis.z * c + geom.vAxis.z * s),
    });
  }
  return out;
}

function evalBezier3D(p0: Vec3Mm, c1: Vec3Mm, c2: Vec3Mm, p1: Vec3Mm, t: number): Vec3Mm {
  const u = 1 - t;
  const w0 = u * u * u;
  const w1 = 3 * u * u * t;
  const w2 = 3 * u * t * t;
  const w3 = t * t * t;
  return {
    x: roundCoordMm(w0 * p0.x + w1 * c1.x + w2 * c2.x + w3 * p1.x),
    y: roundCoordMm(w0 * p0.y + w1 * c1.y + w2 * c2.y + w3 * p1.y),
    z: roundCoordMm(w0 * p0.z + w1 * c1.z + w2 * c2.z + w3 * p1.z),
  };
}

function evalBSpline3D(a: Vec3Mm, b: Vec3Mm, c: Vec3Mm, d: Vec3Mm, t: number): Vec3Mm {
  const t2 = t * t;
  const t3 = t2 * t;
  const u = 1 - t;
  const b0 = (u * u * u) / 6;
  const b1 = (3 * t3 - 6 * t2 + 4) / 6;
  const b2 = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6;
  const b3 = t3 / 6;
  return {
    x: roundCoordMm(b0 * a.x + b1 * b.x + b2 * c.x + b3 * d.x),
    y: roundCoordMm(b0 * a.y + b1 * b.y + b2 * c.y + b3 * d.y),
    z: roundCoordMm(b0 * a.z + b1 * b.z + b2 * c.z + b3 * d.z),
  };
}

/** Samples a 3D spline (`'through'` Catmull-Rom or `'control'` uniform cubic B-spline). */
export function sampleSpline3DPoints(
  points: readonly Vec3Mm[],
  options: {
    readonly mode?: SplineCurveMode | undefined;
    readonly segmentsPerSpan?: number | undefined;
  } = {},
): Vec3Mm[] {
  const first = points[0];
  if (!first || points.length < 2) return [...points];
  const last = points[points.length - 1] ?? first;
  if (points.length === 2) return [first, last];
  const mode = options.mode ?? 'through';
  const steps = Math.max(2, options.segmentsPerSpan ?? 10);
  if (mode === 'control') {
    const padded = [first, first, ...points, last, last];
    const out: Vec3Mm[] = [first];
    for (let i = 0; i <= padded.length - 4; i += 1) {
      const a = padded[i];
      const b = padded[i + 1];
      const c = padded[i + 2];
      const d = padded[i + 3];
      if (!a || !b || !c || !d) continue;
      for (let s = 1; s <= steps; s += 1) out.push(evalBSpline3D(a, b, c, d, s / steps));
    }
    return out;
  }
  const out: Vec3Mm[] = [first];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i === 0 ? 0 : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 >= points.length ? points.length - 1 : i + 2];
    if (!p0 || !p1 || !p2 || !p3) continue;
    const c1 = add3(p1, scaleVec3(sub3(p2, p0), 1 / 6));
    const c2 = add3(p2, scaleVec3(sub3(p1, p3), 1 / 6));
    for (let s = 1; s < steps; s += 1) out.push(evalBezier3D(p1, c1, c2, p2, s / steps));
    out.push(p2);
  }
  return out;
}

/** Fits an orthonormal plane to 3D points using Newell's normal and centroid origin. */
export function fitPlaneToPoints3D(points: readonly Vec3Mm[]): FittedPlane3D | null {
  if (points.length < 3) return null;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const p of points) {
    cx += p.x;
    cy += p.y;
    cz += p.z;
  }
  const origin: Vec3Mm = { x: cx / points.length, y: cy / points.length, z: cz / points.length };
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (!a || !b) continue;
    nx += (a.y - b.y) * (a.z + b.z);
    ny += (a.z - b.z) * (a.x + b.x);
    nz += (a.x - b.x) * (a.y + b.y);
  }
  const nLen = Math.hypot(nx, ny, nz);
  if (nLen < 1e-8) return null;
  const normal: Vec3 = { x: nx / nLen, y: ny / nLen, z: nz / nLen };
  const ref = Math.abs(normal.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const xAxis = normalizeVec3(crossVec3(ref, normal));
  const yAxis = normalizeVec3(crossVec3(normal, xAxis));
  let maxDeviationMm = 0;
  for (const p of points) {
    maxDeviationMm = Math.max(maxDeviationMm, Math.abs(dotVec3(sub3(p, origin), normal)));
  }
  return {
    origin,
    normal,
    xAxis,
    yAxis,
    maxDeviationMm,
    isPlanar: maxDeviationMm <= COPLANAR_TOL_MM,
  };
}

/** Projects a 3D world point onto a 2D plane frame. */
export function projectPoint3DToPlane(pt: Vec3Mm, frame: PlaneFrame3D): Vec2Mm {
  const rel = sub3(pt, frame.origin);
  return { x: dotVec3(rel, frame.xAxis), y: dotVec3(rel, frame.yAxis) };
}

type ChainEdge = {
  readonly id: NodeId;
  readonly u: number;
  readonly v: number;
  readonly segment: CurveSegment3D;
};

function reverseSegment3D(seg: CurveSegment3D): CurveSegment3D {
  if (seg.kind === 'line') return { kind: 'line', startMm: seg.endMm, endMm: seg.startMm };
  if (seg.kind === 'arc3') {
    return { kind: 'arc3', startMm: seg.endMm, midMm: seg.midMm, endMm: seg.startMm };
  }
  return { kind: 'spline', pointsMm: [...seg.pointsMm].reverse(), mode: seg.mode };
}

function buildChainEdges(sketch: SketchNode): {
  readonly vertices: Vec3Mm[];
  readonly edges: ChainEdge[];
} {
  const pts = new Map<NodeId, Vec3Mm>();
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind === 'point') pts.set(ent.id, getSketchPoint3D(ent));
  }
  const vertices: Vec3Mm[] = [];
  const pidToVert = new Map<NodeId, number>();
  const vertOf = (pid: NodeId): number | null => {
    const hit = pidToVert.get(pid);
    if (hit !== undefined) return hit;
    const pos = pts.get(pid);
    if (!pos) return null;
    for (let i = 0; i < vertices.length; i += 1) {
      const existing = vertices[i];
      if (existing && distance3DMm(existing, pos) <= VERTEX_MERGE_TOL_MM) {
        pidToVert.set(pid, i);
        return i;
      }
    }
    const idx = vertices.length;
    vertices.push(pos);
    pidToVert.set(pid, idx);
    return idx;
  };
  const edges: ChainEdge[] = [];
  for (const ent of Object.values(sketch.entities)) {
    if (ent.construction || ent.reference === true) continue;
    const edge = entityToChainEdge(ent, pts, vertOf);
    if (edge) edges.push(edge);
  }
  return { vertices, edges };
}

function entityToChainEdge(
  ent: SketchEntity,
  pts: ReadonlyMap<NodeId, Vec3Mm>,
  vertOf: (pid: NodeId) => number | null,
): ChainEdge | null {
  if (ent.kind === 'line') {
    const u = vertOf(ent.startPointId);
    const v = vertOf(ent.endPointId);
    const a = pts.get(ent.startPointId);
    const b = pts.get(ent.endPointId);
    if (u === null || v === null || !a || !b || distance3DMm(a, b) <= EPS_LEN) return null;
    return { id: ent.id, u, v, segment: { kind: 'line', startMm: a, endMm: b } };
  }
  if (ent.kind === 'arc') {
    const u = vertOf(ent.startPointId);
    const v = vertOf(ent.endPointId);
    const a = pts.get(ent.startPointId);
    const m = pts.get(ent.midPointId);
    const b = pts.get(ent.endPointId);
    if (u === null || v === null || !a || !m || !b || distance3DMm(a, b) <= EPS_LEN) return null;
    return { id: ent.id, u, v, segment: { kind: 'arc3', startMm: a, midMm: m, endMm: b } };
  }
  if (ent.kind === 'spline' && ent.controlPointIds.length >= 2) {
    const firstId = ent.controlPointIds[0];
    const lastId = ent.controlPointIds[ent.controlPointIds.length - 1];
    if (!firstId || !lastId) return null;
    const u = vertOf(firstId);
    const v = vertOf(lastId);
    const ctrl = ent.controlPointIds
      .map((id) => pts.get(id))
      .filter((p): p is Vec3Mm => p !== undefined);
    if (u === null || v === null || ctrl.length < 2) return null;
    return {
      id: ent.id,
      u,
      v,
      segment: { kind: 'spline', pointsMm: ctrl, mode: ent.curveMode ?? 'through' },
    };
  }
  return null;
}

function sampleSegment3D(seg: CurveSegment3D): Vec3Mm[] {
  if (seg.kind === 'line') return [seg.startMm, seg.endMm];
  if (seg.kind === 'arc3') return sampleArc3DPoints(seg.startMm, seg.midMm, seg.endMm, 24);
  return sampleSpline3DPoints(seg.pointsMm, { mode: seg.mode, segmentsPerSpan: 10 });
}

function buildCoplanarProfile(
  id: string,
  segments: readonly CurveSegment3D[],
): ExtractedCoplanarProfile3D | null {
  const samplePts: Vec3Mm[] = [];
  for (const seg of segments) {
    const pts = sampleSegment3D(seg);
    for (let i = 0; i < pts.length - 1; i += 1) {
      const p = pts[i];
      if (p) samplePts.push(p);
    }
  }
  const frame = fitPlaneToPoints3D(samplePts);
  if (!frame || !frame.isPlanar) return null;
  const segs2d: ProfileSegmentMm[] = [];
  for (const seg of segments) {
    if (seg.kind === 'line') {
      segs2d.push({ kind: 'line', endMm: projectPoint3DToPlane(seg.endMm, frame) });
    } else if (seg.kind === 'arc3') {
      segs2d.push({
        kind: 'arc',
        midMm: projectPoint3DToPlane(seg.midMm, frame),
        endMm: projectPoint3DToPlane(seg.endMm, frame),
      });
    } else {
      const sampled = sampleSpline3DPoints(seg.pointsMm, { mode: seg.mode, segmentsPerSpan: 8 });
      for (let i = 1; i < sampled.length; i += 1) {
        const pt = sampled[i];
        if (pt) segs2d.push({ kind: 'line', endMm: projectPoint3DToPlane(pt, frame) });
      }
    }
  }
  const pointsMm = samplePts.map((p) => projectPoint3DToPlane(p, frame));
  const pFirst = pointsMm[0];
  if (!pFirst || pointsMm.length < 3 || segs2d.length === 0) return null;
  let signed2 = 0;
  let minX = pFirst.x;
  let maxX = minX;
  let minY = pFirst.y;
  let maxY = minY;
  for (let i = 0; i < pointsMm.length; i += 1) {
    const a = pointsMm[i];
    const b = pointsMm[(i + 1) % pointsMm.length];
    if (!a || !b) continue;
    signed2 += a.x * b.y - b.x * a.y;
    minX = Math.min(minX, a.x);
    maxX = Math.max(maxX, a.x);
    minY = Math.min(minY, a.y);
    maxY = Math.max(maxY, a.y);
  }
  const areaMm2 = Math.abs(signed2) / 2;
  if (areaMm2 <= 1e-4) return null;
  return {
    id,
    frame,
    pointsMm,
    startMm: pFirst,
    segmentsMm: segs2d,
    boundsMm: { minX, minY, maxX, maxY },
    areaMm2,
  };
}

/** Extracts connected 3D curves (for Sweep) and coplanar closed loops (for Extrude/Revolve/Loft). */
export function extract3DSketchCurvesAndProfiles(sketch: SketchNode): Extracted3DSketchGeometry {
  const { edges } = buildChainEdges(sketch);
  if (edges.length === 0) return { coplanarProfiles: [], curves3d: [] };
  const adj = new Map<number, number[]>();
  const link = (v: number, edgeIdx: number) => {
    const list = adj.get(v) ?? [];
    list.push(edgeIdx);
    adj.set(v, list);
  };
  edges.forEach((e, i) => {
    link(e.u, i);
    link(e.v, i);
  });
  const used = new Set<number>();
  const curves3d: ExtractedCurve3D[] = [];
  const coplanarProfiles: ExtractedCoplanarProfile3D[] = [];

  const walkFrom = (startVert: number, firstEdgeIdx: number): void => {
    const segs: CurveSegment3D[] = [];
    let cur = startVert;
    let nextEdgeIdx: number | undefined = firstEdgeIdx;
    while (nextEdgeIdx !== undefined) {
      const e = edges[nextEdgeIdx];
      if (!e) break;
      used.add(nextEdgeIdx);
      const forward = e.u === cur;
      segs.push(forward ? e.segment : reverseSegment3D(e.segment));
      cur = forward ? e.v : e.u;
      if (cur === startVert) break;
      const cand = (adj.get(cur) ?? []).filter((idx) => !used.has(idx));
      nextEdgeIdx =
        cand.length === 1 || (cur !== startVert && cand.length > 0) ? cand[0] : undefined;
    }
    const closed = cur === startVert && segs.length > 0;
    const id = `${sketch.id}:c3d:${String(curves3d.length)}`;
    curves3d.push({ id, closed, segments: segs });
    if (closed) {
      const prof = buildCoplanarProfile(
        `${sketch.id}:prof3d:${String(coplanarProfiles.length)}`,
        segs,
      );
      if (prof) coplanarProfiles.push(prof);
    }
  };

  for (let i = 0; i < edges.length; i += 1) {
    const edge = edges[i];
    if (!edge || used.has(i)) continue;
    const degU = (adj.get(edge.u) ?? []).length;
    const degV = (adj.get(edge.v) ?? []).length;
    if (degU === 1) walkFrom(edge.u, i);
    else if (degV === 1) walkFrom(edge.v, i);
  }
  for (let i = 0; i < edges.length; i += 1) {
    const edge = edges[i];
    if (edge && !used.has(i)) walkFrom(edge.u, i);
  }
  return { coplanarProfiles, curves3d };
}
