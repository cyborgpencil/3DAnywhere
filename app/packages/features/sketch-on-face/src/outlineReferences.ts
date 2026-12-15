import type {
  IdGenerator,
  NodeId,
  SketchCircleEntity,
  SketchLineEntity,
  SketchNode,
  SketchPointEntity,
  Vec2Mm,
  Vec3,
} from '@3da/core';
import { roundCoordMm } from '@3da/sketch';
import { detectFullCircleLoop2D, type CanonicalOutlineCircle } from './circleOutlineFit';
import type { WorldBoundarySegment } from './outline';
import { crossVec3, dotVec3, normalizeVec3, subVec3 } from './planeMath';
import type { FacePlane } from './types';

export type { CanonicalOutlineCircle };

export type CanonicalOutlineEdge = {
  readonly startIdx: number;
  readonly endIdx: number;
};

export type CanonicalOutline2D = {
  readonly points: readonly Vec2Mm[];
  readonly edges: readonly CanonicalOutlineEdge[];
  readonly circles: readonly CanonicalOutlineCircle[];
};

export type MatchedReferenceEntities = {
  readonly points: readonly SketchPointEntity[];
  readonly lines: readonly SketchLineEntity[];
  readonly circles: readonly SketchCircleEntity[];
  readonly changed: boolean;
};

/** Projects a 3D world point onto a face plane's local 2D coordinates (mm). */
export function projectWorldToFacePlane(worldPt: Vec3, plane: FacePlane): Vec2Mm {
  const n = normalizeVec3(plane.normal);
  const xAxis = normalizeVec3(plane.xAxis);
  const yAxis = normalizeVec3(crossVec3(n, xAxis));
  const rel = subVec3(worldPt, plane.originMm);
  return {
    x: roundCoordMm(dotVec3(rel, xAxis)),
    y: roundCoordMm(dotVec3(rel, yAxis)),
  };
}

function quantKey2d(pt: Vec2Mm): string {
  return `${String(Math.round(pt.x * 1000))}:${String(Math.round(pt.y * 1000))}`;
}

function edgeKey2d(a: number, b: number): string {
  return a < b ? `${String(a)}|${String(b)}` : `${String(b)}|${String(a)}`;
}

function buildWeldedGraph(worldSegments: readonly WorldBoundarySegment[], plane: FacePlane) {
  const vertices: Vec2Mm[] = [];
  const keyToIdx = new Map<string, number>();
  const adj = new Map<number, Set<number>>();
  const ensureVertex = (pt: Vec2Mm): number => {
    const key = quantKey2d(pt);
    const existing = keyToIdx.get(key);
    if (existing !== undefined) return existing;
    const idx = vertices.length;
    vertices.push(pt);
    keyToIdx.set(key, idx);
    adj.set(idx, new Set());
    return idx;
  };
  for (const seg of worldSegments) {
    const a = projectWorldToFacePlane(seg.a, plane);
    const b = projectWorldToFacePlane(seg.b, plane);
    if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-4) continue;
    const ia = ensureVertex(a);
    const ib = ensureVertex(b);
    if (ia === ib) continue;
    adj.get(ia)?.add(ib);
    adj.get(ib)?.add(ia);
  }
  return { vertices, adj };
}

function isCollinearMidVertex(u: Vec2Mm, v: Vec2Mm, w: Vec2Mm): boolean {
  const d1x = v.x - u.x;
  const d1y = v.y - u.y;
  const d2x = w.x - v.x;
  const d2y = w.y - v.y;
  const len1 = Math.hypot(d1x, d1y);
  const len2 = Math.hypot(d2x, d2y);
  if (len1 < 1e-6 || len2 < 1e-6) return false;
  const dot = (d1x * d2x + d1y * d2y) / (len1 * len2);
  if (dot <= 0.99999) return false;
  const segLen = Math.hypot(w.x - u.x, w.y - u.y);
  if (segLen < 1e-6) return false;
  const cross = Math.abs((v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x));
  return cross / segLen < 1e-3;
}

function mergeCollinearVertices(vertices: readonly Vec2Mm[], adj: Map<number, Set<number>>): void {
  let merged = true;
  while (merged) {
    merged = false;
    for (const [vIdx, neighbors] of adj.entries()) {
      if (neighbors.size !== 2) continue;
      const [uIdx, wIdx] = [...neighbors];
      if (uIdx === undefined || wIdx === undefined || uIdx === wIdx) continue;
      if (adj.get(uIdx)?.has(wIdx)) continue;
      const u = vertices[uIdx];
      const v = vertices[vIdx];
      const w = vertices[wIdx];
      if (!u || !v || !w || !isCollinearMidVertex(u, v, w)) continue;
      adj.get(uIdx)?.delete(vIdx);
      adj.get(wIdx)?.delete(vIdx);
      adj.get(uIdx)?.add(wIdx);
      adj.get(wIdx)?.add(uIdx);
      adj.delete(vIdx);
      merged = true;
      break;
    }
  }
}

function signedArea2d(loop: readonly number[], vertices: readonly Vec2Mm[]): number {
  let acc = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const a = vertices[loop[i] ?? -1];
    const b = vertices[loop[(i + 1) % loop.length] ?? -1];
    if (a && b) acc += a.x * b.y - b.x * a.y;
  }
  return acc * 0.5;
}

function comparePoints(a: Vec2Mm, b: Vec2Mm): number {
  if (Math.abs(a.x - b.x) > 1e-4) return a.x - b.x;
  return a.y - b.y;
}

function normalizeLoopOrder(
  loop: number[],
  vertices: readonly Vec2Mm[],
  closed: boolean,
): number[] {
  if (loop.length < 2) return loop;
  let ordered = [...loop];
  if (closed && ordered.length >= 3 && signedArea2d(ordered, vertices) < 0) {
    ordered.reverse();
  }
  if (!closed) {
    const first = vertices[ordered[0] ?? -1];
    const last = vertices[ordered[ordered.length - 1] ?? -1];
    if (first && last && comparePoints(last, first) < 0) ordered.reverse();
    return ordered;
  }
  let minPos = 0;
  for (let i = 1; i < ordered.length; i += 1) {
    const cur = vertices[ordered[i] ?? -1];
    const best = vertices[ordered[minPos] ?? -1];
    if (cur && best && comparePoints(cur, best) < 0) minPos = i;
  }
  ordered = [...ordered.slice(minPos), ...ordered.slice(0, minPos)];
  return ordered;
}

function extractOrderedChains(
  vertices: readonly Vec2Mm[],
  adj: Map<number, Set<number>>,
): { readonly chain: number[]; readonly closed: boolean }[] {
  const usedEdges = new Set<string>();
  const chains: { readonly chain: number[]; readonly closed: boolean }[] = [];
  const activeIndices = [...adj.keys()].filter((idx) => (adj.get(idx)?.size ?? 0) > 0);
  activeIndices.sort((a, b) => {
    const pa = vertices[a];
    const pb = vertices[b];
    return pa && pb ? comparePoints(pa, pb) : a - b;
  });

  const walkFrom = (start: number, firstNext: number): void => {
    const loop: number[] = [start];
    let prev = start;
    let cur = firstNext;
    usedEdges.add(edgeKey2d(prev, cur));
    while (cur !== start) {
      loop.push(cur);
      const next = [...(adj.get(cur) ?? [])].find(
        (cand) => cand !== prev && !usedEdges.has(edgeKey2d(cur, cand)),
      );
      if (next === undefined) break;
      usedEdges.add(edgeKey2d(cur, next));
      prev = cur;
      cur = next;
    }
    const closed = cur === start;
    chains.push({ chain: normalizeLoopOrder(loop, vertices, closed), closed });
  };

  for (const idx of activeIndices) {
    const neighbors = [...(adj.get(idx) ?? [])];
    if (neighbors.length !== 1) continue;
    for (const next of neighbors) {
      if (!usedEdges.has(edgeKey2d(idx, next))) walkFrom(idx, next);
    }
  }
  for (const idx of activeIndices) {
    for (const next of adj.get(idx) ?? []) {
      if (!usedEdges.has(edgeKey2d(idx, next))) walkFrom(idx, next);
    }
  }
  chains.sort((a, b) => {
    const pa = vertices[a.chain[0] ?? -1];
    const pb = vertices[b.chain[0] ?? -1];
    return pa && pb ? comparePoints(pa, pb) : 0;
  });
  return chains;
}

/** Projects boundary segments onto a face plane, merges collinear edges, and orders deterministically. */
export function buildCanonicalFaceOutline2D(
  worldSegments: readonly WorldBoundarySegment[],
  plane: FacePlane,
): CanonicalOutline2D {
  const { vertices, adj } = buildWeldedGraph(worldSegments, plane);
  mergeCollinearVertices(vertices, adj);
  const chains = extractOrderedChains(vertices, adj);
  const points: Vec2Mm[] = [];
  const edges: CanonicalOutlineEdge[] = [];
  const circles: CanonicalOutlineCircle[] = [];
  const remap = new Map<number, number>();
  const ensureOutIdx = (origIdx: number): number => {
    const existing = remap.get(origIdx);
    if (existing !== undefined) return existing;
    const pt = vertices[origIdx] ?? { x: 0, y: 0 };
    const nextIdx = points.length;
    points.push({ x: roundCoordMm(pt.x), y: roundCoordMm(pt.y) });
    remap.set(origIdx, nextIdx);
    return nextIdx;
  };
  const emittedEdges = new Set<string>();
  for (const { chain, closed } of chains) {
    if (chain.length < 2) continue;
    if (closed) {
      const chainPts = chain.map((idx) => vertices[idx] ?? { x: 0, y: 0 });
      const detectedCircle = detectFullCircleLoop2D(chainPts);
      if (detectedCircle) {
        circles.push(detectedCircle);
        continue;
      }
    }
    const count = closed ? chain.length : chain.length - 1;
    for (let i = 0; i < count; i += 1) {
      const aOrig = chain[i];
      const bOrig = chain[(i + 1) % chain.length];
      if (aOrig === undefined || bOrig === undefined) continue;
      const startIdx = ensureOutIdx(aOrig);
      const endIdx = ensureOutIdx(bOrig);
      const key = edgeKey2d(startIdx, endIdx);
      if (startIdx !== endIdx && !emittedEdges.has(key)) {
        emittedEdges.add(key);
        edges.push({ startIdx, endIdx });
      }
    }
  }
  circles.sort((a, b) => comparePoints(a.center, b.center) || a.diameterMm - b.diameterMm);
  return { points, edges, circles };
}

function assignPointIds(
  oldPoints: readonly SketchPointEntity[],
  newPoints: readonly Vec2Mm[],
  nextId: IdGenerator,
): NodeId[] {
  if (oldPoints.length === newPoints.length && oldPoints.length > 0) {
    return oldPoints.map((pt) => pt.id);
  }
  const assigned: (NodeId | undefined)[] = Array.from({ length: newPoints.length });
  const usedOld = new Set<NodeId>();
  for (let i = 0; i < newPoints.length; i += 1) {
    const target = newPoints[i];
    if (!target) continue;
    let best: SketchPointEntity | undefined;
    let bestDist = 1e-2;
    for (const old of oldPoints) {
      if (usedOld.has(old.id)) continue;
      const d = Math.hypot(old.xMm - target.x, old.yMm - target.y);
      if (d <= bestDist) {
        bestDist = d;
        best = old;
      }
    }
    if (best) {
      assigned[i] = best.id;
      usedOld.add(best.id);
    }
  }
  const unusedOld = oldPoints.filter((pt) => !usedOld.has(pt.id));
  let poolIdx = 0;
  return assigned.map((id) => {
    if (id !== undefined) return id;
    const reused = unusedOld[poolIdx];
    poolIdx += 1;
    return reused ? reused.id : nextId();
  });
}

function assignLineIds(
  oldLines: readonly SketchLineEntity[],
  edges: readonly CanonicalOutlineEdge[],
  pointIds: readonly NodeId[],
  nextId: IdGenerator,
): NodeId[] {
  const assigned: (NodeId | undefined)[] = Array.from({ length: edges.length });
  const usedOld = new Set<NodeId>();
  for (let i = 0; i < edges.length; i += 1) {
    const edge = edges[i];
    if (!edge) continue;
    const sId = pointIds[edge.startIdx];
    const eId = pointIds[edge.endIdx];
    const match = oldLines.find(
      (ln) =>
        !usedOld.has(ln.id) &&
        ((ln.startPointId === sId && ln.endPointId === eId) ||
          (ln.startPointId === eId && ln.endPointId === sId)),
    );
    if (match) {
      assigned[i] = match.id;
      usedOld.add(match.id);
    }
  }
  const unusedOld = oldLines.filter((ln) => !usedOld.has(ln.id));
  let poolIdx = 0;
  return assigned.map((id) => {
    if (id !== undefined) return id;
    const reused = unusedOld[poolIdx];
    poolIdx += 1;
    return reused ? reused.id : nextId();
  });
}

function assignCirclePairs(
  oldCircles: readonly SketchCircleEntity[],
  oldPointMap: ReadonlyMap<NodeId, SketchPointEntity>,
  newCircles: readonly CanonicalOutlineCircle[],
  nextId: IdGenerator,
): { readonly circleId: NodeId; readonly centerPointId: NodeId }[] {
  if (oldCircles.length === newCircles.length && oldCircles.length > 0) {
    return oldCircles.map((c) => ({ circleId: c.id, centerPointId: c.centerPointId }));
  }
  const assigned: ({ readonly circleId: NodeId; readonly centerPointId: NodeId } | undefined)[] =
    Array.from({ length: newCircles.length });
  const usedOld = new Set<NodeId>();
  for (let i = 0; i < newCircles.length; i += 1) {
    const target = newCircles[i];
    if (!target) continue;
    let best: SketchCircleEntity | undefined;
    let bestDist = 1e-2;
    for (const old of oldCircles) {
      if (usedOld.has(old.id)) continue;
      const center = oldPointMap.get(old.centerPointId);
      if (!center) continue;
      const d = Math.hypot(center.xMm - target.center.x, center.yMm - target.center.y);
      if (d <= bestDist) {
        bestDist = d;
        best = old;
      }
    }
    if (best) {
      assigned[i] = { circleId: best.id, centerPointId: best.centerPointId };
      usedOld.add(best.id);
    }
  }
  const unusedOld = oldCircles.filter((c) => !usedOld.has(c.id));
  let poolIdx = 0;
  return assigned.map((pair) => {
    if (pair) return pair;
    const reused = unusedOld[poolIdx];
    poolIdx += 1;
    return reused
      ? { circleId: reused.id, centerPointId: reused.centerPointId }
      : { circleId: nextId(), centerPointId: nextId() };
  });
}

function didReferencesChange(
  oldPoints: readonly SketchPointEntity[],
  oldLines: readonly SketchLineEntity[],
  oldCircles: readonly SketchCircleEntity[],
  points: readonly SketchPointEntity[],
  lines: readonly SketchLineEntity[],
  circles: readonly SketchCircleEntity[],
): boolean {
  if (
    oldPoints.length !== points.length ||
    oldLines.length !== lines.length ||
    oldCircles.length !== circles.length
  ) {
    return true;
  }
  const oldPtMap = new Map(oldPoints.map((p) => [p.id, p]));
  for (const pt of points) {
    const old = oldPtMap.get(pt.id);
    if (!old || Math.abs(old.xMm - pt.xMm) > 1e-4 || Math.abs(old.yMm - pt.yMm) > 1e-4) {
      return true;
    }
  }
  const oldLnMap = new Map(oldLines.map((l) => [l.id, l]));
  for (const ln of lines) {
    const old = oldLnMap.get(ln.id);
    if (!old || old.startPointId !== ln.startPointId || old.endPointId !== ln.endPointId) {
      return true;
    }
  }
  const oldCirMap = new Map(oldCircles.map((c) => [c.id, c]));
  for (const cir of circles) {
    const old = oldCirMap.get(cir.id);
    if (
      !old ||
      old.centerPointId !== cir.centerPointId ||
      Math.abs(old.diameterMm - cir.diameterMm) > 1e-4
    ) {
      return true;
    }
  }
  return false;
}

/** Matches a canonical face outline against existing reference entities in place, preserving IDs. */
export function matchReferenceEntitiesInPlace(
  sketch: SketchNode | null,
  outline: CanonicalOutline2D,
  nextId: IdGenerator,
): MatchedReferenceEntities {
  const existing = Object.values(sketch?.entities ?? {}).filter((e) => e.reference === true);
  const oldCircles = existing.filter((e): e is SketchCircleEntity => e.kind === 'circle');
  const oldCircleCenterIds = new Set(oldCircles.map((c) => c.centerPointId));
  const allOldPoints = existing.filter((e): e is SketchPointEntity => e.kind === 'point');
  const oldPolyPoints = allOldPoints.filter((pt) => !oldCircleCenterIds.has(pt.id));
  const oldLines = existing.filter((e): e is SketchLineEntity => e.kind === 'line');
  const pointIds = assignPointIds(oldPolyPoints, outline.points, nextId);
  const polyPoints: SketchPointEntity[] = outline.points.map((pt, i) => ({
    id: pointIds[i] ?? nextId(),
    kind: 'point',
    xMm: pt.x,
    yMm: pt.y,
    construction: false,
    reference: true,
  }));
  const lineIds = assignLineIds(oldLines, outline.edges, pointIds, nextId);
  const lines: SketchLineEntity[] = outline.edges.map((edge, i) => ({
    id: lineIds[i] ?? nextId(),
    kind: 'line',
    startPointId: pointIds[edge.startIdx] ?? '',
    endPointId: pointIds[edge.endIdx] ?? '',
    construction: false,
    reference: true,
  }));
  const circlePairs = assignCirclePairs(
    oldCircles,
    new Map(allOldPoints.map((pt) => [pt.id, pt])),
    outline.circles,
    nextId,
  );
  const circleCenterPoints: SketchPointEntity[] = outline.circles.map((cir, i) => ({
    id: circlePairs[i]?.centerPointId ?? nextId(),
    kind: 'point',
    xMm: cir.center.x,
    yMm: cir.center.y,
    construction: false,
    reference: true,
  }));
  const circles: SketchCircleEntity[] = outline.circles.map((cir, i) => ({
    id: circlePairs[i]?.circleId ?? nextId(),
    kind: 'circle',
    centerPointId: circleCenterPoints[i]?.id ?? '',
    diameterMm: cir.diameterMm,
    construction: false,
    reference: true,
  }));
  const points = [...polyPoints, ...circleCenterPoints];
  return {
    points,
    lines,
    circles,
    changed: didReferencesChange(allOldPoints, oldLines, oldCircles, points, lines, circles),
  };
}
