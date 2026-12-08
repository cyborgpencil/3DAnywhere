import type { NodeId, SketchEntity, SketchNode } from '@3da/core';
import { buildCoincidentPointMap } from '../loops/coincidentGroups';
import type { ScreenSample } from './boxSelect';

export type SelectToolKind = 'click' | 'box' | 'circle' | 'lasso' | 'paint';

export type SelectModifierOp = 'replace' | 'add' | 'subtract';

export type SelectPointPx = {
  readonly x: number;
  readonly y: number;
};

export type SelectCirclePx = {
  readonly centerX: number;
  readonly centerY: number;
  readonly radiusPx: number;
};

function distSqToSegment(p: SelectPointPx, a: SelectPointPx, b: SelectPointPx): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-9) {
    return (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const qx = a.x + t * dx;
  const qy = a.y + t * dy;
  return (p.x - qx) ** 2 + (p.y - qy) ** 2;
}

function sampleSegmentWithinRadius(
  sample: ScreenSample,
  center: SelectPointPx,
  radiusSq: number,
): boolean {
  for (let i = 0; i < sample.points.length; i += 1) {
    const pt = sample.points[i];
    if (pt && (pt.x - center.x) ** 2 + (pt.y - center.y) ** 2 <= radiusSq) {
      return true;
    }
    if (i > 0) {
      const prev = sample.points[i - 1];
      if (prev && pt && distSqToSegment(center, prev, pt) <= radiusSq) {
        return true;
      }
    }
  }
  if (sample.closed && sample.points.length > 2) {
    const first = sample.points[0];
    const last = sample.points[sample.points.length - 1];
    if (first && last && distSqToSegment(center, last, first) <= radiusSq) {
      return true;
    }
  }
  return false;
}

/** Ids whose screen samples intersect or lie inside a selection circle. */
export function idsInsideSelectCircle(
  samples: readonly ScreenSample[],
  circle: SelectCirclePx,
  crossing = true,
): string[] {
  const rSq = Math.max(0, circle.radiusPx) ** 2;
  const center = { x: circle.centerX, y: circle.centerY };
  return samples
    .filter((sample) => {
      if (sample.points.length === 0) return false;
      if (!crossing) {
        return sample.points.every((pt) => (pt.x - center.x) ** 2 + (pt.y - center.y) ** 2 <= rSq);
      }
      return sampleSegmentWithinRadius(sample, center, rSq);
    })
    .map((s) => s.id);
}

function pointInPolygon(pt: SelectPointPx, polygon: readonly SelectPointPx[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    if (!a || !b) continue;
    const intersects =
      a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function orient(o: SelectPointPx, a: SelectPointPx, b: SelectPointPx): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function segmentsCross(
  a: SelectPointPx,
  b: SelectPointPx,
  c: SelectPointPx,
  d: SelectPointPx,
): boolean {
  const d1 = orient(c, d, a);
  const d2 = orient(c, d, b);
  const d3 = orient(a, b, c);
  const d4 = orient(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function segmentCrossesPolygon(
  a: SelectPointPx,
  b: SelectPointPx,
  polygon: readonly SelectPointPx[],
): boolean {
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const p1 = polygon[j];
    const p2 = polygon[i];
    if (p1 && p2 && segmentsCross(a, b, p1, p2)) {
      return true;
    }
  }
  return false;
}

/** Ids whose screen samples lie inside or cross a closed lasso polygon. */
export function idsInsideSelectLasso(
  samples: readonly ScreenSample[],
  polygon: readonly SelectPointPx[],
  crossing = true,
): string[] {
  if (polygon.length < 3) return [];
  return samples
    .filter((sample) => {
      if (sample.points.length === 0) return false;
      if (!crossing) return sample.points.every((pt) => pointInPolygon(pt, polygon));
      if (sample.points.some((pt) => pointInPolygon(pt, polygon))) return true;
      for (let i = 1; i < sample.points.length; i += 1) {
        const a = sample.points[i - 1];
        const b = sample.points[i];
        if (a && b && segmentCrossesPolygon(a, b, polygon)) return true;
      }
      return false;
    })
    .map((s) => s.id);
}

/** Ids whose screen samples come within `radiusPx` of a swept paint-brush stroke. */
export function idsUnderPaintBrush(
  samples: readonly ScreenSample[],
  strokePoints: readonly SelectPointPx[],
  radiusPx: number,
): string[] {
  if (strokePoints.length === 0) return [];
  const rSq = Math.max(2, radiusPx) ** 2;
  const hitIds: string[] = [];
  for (const sample of samples) {
    if (sample.points.length === 0) continue;
    let hit = strokePoints.some((center) => sampleSegmentWithinRadius(sample, center, rSq));
    if (!hit && strokePoints.length > 1) {
      for (let i = 1; i < strokePoints.length && !hit; i += 1) {
        const a = strokePoints[i - 1];
        const b = strokePoints[i];
        if (!a || !b) continue;
        hit = sample.points.some((pt) => distSqToSegment(pt, a, b) <= rSq);
      }
    }
    if (hit) hitIds.push(sample.id);
  }
  return hitIds;
}

function openEdgeEndpointIds(entity: SketchEntity): readonly NodeId[] {
  if (entity.kind === 'line') return [entity.startPointId, entity.endPointId];
  if (entity.kind === 'arc') return [entity.startPointId, entity.endPointId];
  if (entity.kind === 'spline' && entity.controlPointIds.length >= 2) {
    const first = entity.controlPointIds[0];
    const last = entity.controlPointIds[entity.controlPointIds.length - 1];
    if (first && last && first !== last) return [first, last];
  }
  return [];
}

/** Finds every edge transitively connected to `seedEdgeId` via shared or coincident endpoints. */
export function findConnectedSketchEdges(
  sketch: SketchNode | null | undefined,
  seedEdgeId: NodeId,
): NodeId[] {
  if (!sketch) return [];
  const seed = sketch.entities[seedEdgeId];
  if (!seed) return [];
  if (seed.kind === 'point' || seed.kind === 'circle' || seed.kind === 'ellipse') {
    return [seed.id];
  }
  if (seed.kind === 'spline' && openEdgeEndpointIds(seed).length === 0) {
    return [seed.id];
  }
  const canonical = buildCoincidentPointMap(sketch);
  const canon = (pointId: NodeId): NodeId => canonical.get(pointId) ?? pointId;
  const pointToEdges = new Map<NodeId, Set<NodeId>>();
  const edgeEndpoints = new Map<NodeId, readonly NodeId[]>();
  for (const entity of Object.values(sketch.entities)) {
    const ends = openEdgeEndpointIds(entity).map(canon);
    if (ends.length === 0) continue;
    edgeEndpoints.set(entity.id, ends);
    for (const ptId of ends) {
      let set = pointToEdges.get(ptId);
      if (!set) {
        set = new Set<NodeId>();
        pointToEdges.set(ptId, set);
      }
      set.add(entity.id);
    }
  }
  const visited = new Set<NodeId>([seed.id]);
  const queue: NodeId[] = [seed.id];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    for (const ptId of edgeEndpoints.get(current) ?? []) {
      for (const nextEdge of pointToEdges.get(ptId) ?? []) {
        if (!visited.has(nextEdge)) {
          visited.add(nextEdge);
          queue.push(nextEdge);
        }
      }
    }
  }
  return [...visited].sort();
}

/**
 * Edges connected through a node (double-click on a node): every edge that ends at the node (or
 * a coincident one), plus everything transitively connected to those edges.
 */
export function findConnectedSketchEdgesFromPoint(
  sketch: SketchNode | null | undefined,
  pointId: NodeId,
): NodeId[] {
  if (!sketch) return [];
  const canonical = buildCoincidentPointMap(sketch);
  const canon = (id: NodeId): NodeId => canonical.get(id) ?? id;
  const target = canon(pointId);
  const out = new Set<NodeId>();
  for (const entity of Object.values(sketch.entities)) {
    if (!openEdgeEndpointIds(entity).some((id) => canon(id) === target)) continue;
    for (const id of findConnectedSketchEdges(sketch, entity.id)) out.add(id);
  }
  return [...out].sort();
}
