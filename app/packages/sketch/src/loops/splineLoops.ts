import type { NodeId, SketchNode, SketchPointEntity, Vec2Mm } from '@3da/core';
import { sampleEllipsePoints } from '../geometry/ellipseMath';
import { roundCoordMm } from '../geometry/primitives';
import { sampleSplinePoints } from '../geometry/splineMath';
import type { EdgeRecord } from './detectLoops';
import {
  buildCircleProfileSegments,
  computeProfileAreaMm2,
  sampleCirclePolygonMm,
  type ProfileSegmentMm,
} from './profileSegments';
import type { ClosedProfile } from './types';

function pointAt(
  sketch: SketchNode,
  canonical: ReadonlyMap<NodeId, NodeId>,
  id: NodeId,
): SketchPointEntity | null {
  const canonId = canonical.get(id) ?? id;
  const ent = sketch.entities[canonId] ?? sketch.entities[id];
  return ent?.kind === 'point' ? ent : null;
}

function collectSplinePoints(
  sketch: SketchNode,
  canonical: ReadonlyMap<NodeId, NodeId>,
  controlPointIds: readonly NodeId[],
): { readonly pts: Vec2Mm[]; readonly pointIds: NodeId[] } {
  const pts: Vec2Mm[] = [];
  const pointIds: NodeId[] = [];
  for (const rawId of controlPointIds) {
    const pt = pointAt(sketch, canonical, rawId);
    if (!pt) continue;
    pts.push({ x: pt.xMm, y: pt.yMm });
    pointIds.push(canonical.get(rawId) ?? rawId);
  }
  return { pts, pointIds };
}

/** Collects open spline entities as directed edges for mixed closed-loop and open-chain detection. */
export function collectSplineEdges(
  sketch: SketchNode,
  canonical: ReadonlyMap<NodeId, NodeId>,
): EdgeRecord[] {
  const edges: EdgeRecord[] = [];
  for (const entity of Object.values(sketch.entities)) {
    if (entity.construction || entity.reference || entity.kind !== 'spline') continue;
    const firstId = entity.controlPointIds[0];
    const lastId = entity.controlPointIds[entity.controlPointIds.length - 1];
    if (!firstId || !lastId) continue;
    const startId = canonical.get(firstId) ?? firstId;
    const endId = canonical.get(lastId) ?? lastId;
    if (startId === endId) continue;
    const { pts } = collectSplinePoints(sketch, canonical, entity.controlPointIds);
    const startMm = pts[0];
    const endMm = pts[pts.length - 1];
    if (pts.length < 2 || !startMm || !endMm) continue;
    if (Math.hypot(endMm.x - startMm.x, endMm.y - startMm.y) <= 1e-4) continue;
    const sampled = sampleSplinePoints(pts, {
      closed: false,
      mode: entity.curveMode ?? 'through',
      segmentsPerSpan: 10,
    });
    edges.push({
      id: entity.id,
      kind: 'spline',
      startPointId: startId,
      endPointId: endId,
      startMm,
      endMm,
      forwardPoints: sampled.length >= 2 ? sampled : pts,
    });
  }
  return edges;
}

function signedAreaAndCentroid(ring: readonly Vec2Mm[]): {
  readonly signedArea: number;
  readonly centroidMm: Vec2Mm;
} {
  let doubleArea = 0;
  let cxAcc = 0;
  let cyAcc = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (!a || !b) continue;
    const cross = a.x * b.y - b.x * a.y;
    doubleArea += cross;
    cxAcc += (a.x + b.x) * cross;
    cyAcc += (a.y + b.y) * cross;
  }
  const signedArea = doubleArea / 2;
  if (Math.abs(signedArea) <= 1e-6) {
    return { signedArea: 0, centroidMm: ring[0] ?? { x: 0, y: 0 } };
  }
  return {
    signedArea,
    centroidMm: {
      x: roundCoordMm(cxAcc / (3 * doubleArea)),
      y: roundCoordMm(cyAcc / (3 * doubleArea)),
    },
  };
}

export function extractCircleProfiles(
  sketch: SketchNode,
): Omit<ClosedProfile, 'id' | 'index' | 'label'>[] {
  const circles: Omit<ClosedProfile, 'id' | 'index' | 'label'>[] = [];
  for (const entity of Object.values(sketch.entities)) {
    if (
      entity.kind !== 'circle' ||
      entity.construction ||
      entity.reference ||
      entity.diameterMm <= 0
    ) {
      continue;
    }
    const center = pointAt(sketch, new Map(), entity.centerPointId);
    if (!center) continue;
    const radius = entity.diameterMm / 2;
    const centerMm = { x: center.xMm, y: center.yMm };
    const pathSegments = buildCircleProfileSegments(centerMm, radius);
    circles.push({
      kind: 'circle',
      entityIds: [entity.id],
      pointIds: [center.id],
      polygonMm: sampleCirclePolygonMm(centerMm, radius),
      segmentsMm: pathSegments.segmentsMm,
      areaMm2: roundCoordMm(computeProfileAreaMm2(pathSegments)),
      centroidMm: centerMm,
    });
  }
  return circles;
}

/** Extracts standalone self-closed spline loops as polygon-sampled closed profiles for Extrude. */
export function extractClosedSplineProfiles(
  sketch: SketchNode,
  canonical: ReadonlyMap<NodeId, NodeId>,
): Omit<ClosedProfile, 'id' | 'index' | 'label'>[] {
  const profiles: Omit<ClosedProfile, 'id' | 'index' | 'label'>[] = [];
  for (const entity of Object.values(sketch.entities)) {
    if (entity.construction || entity.reference || entity.kind !== 'spline') continue;
    if (entity.controlPointIds.length < 3) continue;
    const firstId = entity.controlPointIds[0];
    const lastId = entity.controlPointIds[entity.controlPointIds.length - 1];
    if (!firstId || !lastId) continue;
    const { pts, pointIds } = collectSplinePoints(sketch, canonical, entity.controlPointIds);
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (!first || !last) continue;
    const sameEndpoint =
      (canonical.get(firstId) ?? firstId) === (canonical.get(lastId) ?? lastId) ||
      Math.hypot(last.x - first.x, last.y - first.y) <= 1e-4;
    if (!sameEndpoint) continue;
    const rawRing = pts.slice(0, -1);
    const ringIds = pointIds.slice(0, -1);
    if (rawRing.length < 3) continue;
    const sampledLoop = sampleSplinePoints(rawRing, {
      closed: true,
      mode: entity.curveMode ?? 'through',
      segmentsPerSpan: 10,
    });
    const ring =
      sampledLoop.length >= 4 &&
      sampledLoop[0]?.x === sampledLoop[sampledLoop.length - 1]?.x &&
      sampledLoop[0]?.y === sampledLoop[sampledLoop.length - 1]?.y
        ? sampledLoop.slice(0, -1)
        : rawRing;
    if (ring.length < 3) continue;
    const metrics = signedAreaAndCentroid(ring);
    if (Math.abs(metrics.signedArea) <= 1e-6) continue;
    const ccwRing = metrics.signedArea < 0 ? [...ring].reverse() : ring;
    const ccwIds = metrics.signedArea < 0 ? [...ringIds].reverse() : ringIds;
    const startMm = ccwRing[0];
    if (!startMm) continue;
    const segmentsMm: ProfileSegmentMm[] = ccwRing.map((_, idx) => ({
      kind: 'line',
      endMm: ccwRing[(idx + 1) % ccwRing.length] ?? startMm,
      entityId: entity.id,
    }));
    profiles.push({
      kind: 'polygon',
      entityIds: [entity.id],
      pointIds: ccwIds,
      polygonMm: ccwRing,
      startMm,
      segmentsMm,
      areaMm2: roundCoordMm(Math.abs(metrics.signedArea)),
      centroidMm: metrics.centroidMm,
    });
  }
  return profiles;
}

/** Extracts standalone closed ellipses as sampled closed profiles for Extrude. */
export function extractEllipseProfiles(
  sketch: SketchNode,
): Omit<ClosedProfile, 'id' | 'index' | 'label'>[] {
  const profiles: Omit<ClosedProfile, 'id' | 'index' | 'label'>[] = [];
  for (const entity of Object.values(sketch.entities)) {
    if (
      entity.construction ||
      entity.reference ||
      entity.kind !== 'ellipse' ||
      entity.majorRadiusMm <= 0 ||
      entity.minorRadiusMm <= 0
    ) {
      continue;
    }
    const center = pointAt(sketch, new Map(), entity.centerPointId);
    if (!center) continue;
    const centerMm = { x: center.xMm, y: center.yMm };
    const sampled = sampleEllipsePoints(
      centerMm,
      entity.majorRadiusMm,
      entity.minorRadiusMm,
      entity.angleDeg,
      64,
    );
    const ring = sampled.slice(0, -1);
    const startMm = ring[0];
    if (ring.length < 3 || !startMm) continue;
    const segmentsMm: ProfileSegmentMm[] = ring.map((_, idx) => ({
      kind: 'line',
      endMm: ring[(idx + 1) % ring.length] ?? startMm,
      entityId: entity.id,
    }));
    profiles.push({
      kind: 'polygon',
      entityIds: [entity.id],
      pointIds: [center.id],
      polygonMm: ring,
      startMm,
      segmentsMm,
      areaMm2: roundCoordMm(Math.PI * entity.majorRadiusMm * entity.minorRadiusMm),
      centroidMm: centerMm,
    });
  }
  return profiles;
}
