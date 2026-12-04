import type {
  NodeId,
  SketchDimension,
  SketchEntity,
  SketchNode,
  SketchPointEntity,
  Vec2Mm,
} from '@3da/core';
import { computeThreePointArc, sampleArcPoints } from '../geometry/arcMath';
import { distanceMm, roundCoordMm } from '../geometry/primitives';
import { buildCoincidentPointMap } from './coincidentGroups';
import {
  buildCircleProfileSegments,
  buildSegmentsFromWalk,
  computeProfileAreaMm2,
  computeProfileSignedAreaMm2,
  sampleCirclePolygonMm,
} from './profileSegments';
import type { ClosedProfile, OpenPath, SketchTopologyAnalysis } from './types';

export type EdgeRecord = {
  readonly id: NodeId;
  readonly kind: 'line' | 'arc';
  readonly startPointId: NodeId;
  readonly endPointId: NodeId;
  readonly startMm: Vec2Mm;
  readonly endMm: Vec2Mm;
  readonly arcMidMm?: Vec2Mm | undefined;
  readonly forwardPoints: readonly Vec2Mm[];
};

type HalfEdge = {
  readonly id: string;
  readonly edgeId: NodeId;
  readonly edge: EdgeRecord;
  readonly reversed: boolean;
  readonly from: NodeId;
  readonly to: NodeId;
  readonly outAngle: number;
  readonly points: readonly Vec2Mm[];
  twinId: string;
};

function getPointEntity(
  entities: Readonly<Record<NodeId, SketchEntity>>,
  id: NodeId,
): SketchPointEntity | null {
  const ent = entities[id];
  return ent?.kind === 'point' ? ent : null;
}

export function collectEdges(sketch: SketchNode): EdgeRecord[] {
  const edges: EdgeRecord[] = [];
  const canonical = buildCoincidentPointMap(sketch);
  const canon = (id: NodeId): NodeId => canonical.get(id) ?? id;
  for (const entity of Object.values(sketch.entities)) {
    if (
      entity.construction ||
      entity.reference ||
      (entity.kind !== 'line' && entity.kind !== 'arc')
    ) {
      continue;
    }
    const startId = canon(entity.startPointId);
    const endId = canon(entity.endPointId);
    if (startId === endId) {
      continue;
    }
    const start =
      getPointEntity(sketch.entities, startId) ??
      getPointEntity(sketch.entities, entity.startPointId);
    const end =
      getPointEntity(sketch.entities, endId) ?? getPointEntity(sketch.entities, entity.endPointId);
    if (!start || !end) {
      continue;
    }
    const sPt = { x: start.xMm, y: start.yMm };
    const ePt = { x: end.xMm, y: end.yMm };
    if (entity.kind === 'line') {
      edges.push({
        id: entity.id,
        kind: 'line',
        startPointId: startId,
        endPointId: endId,
        startMm: sPt,
        endMm: ePt,
        forwardPoints: [sPt, ePt],
      });
      continue;
    }
    const mid = getPointEntity(sketch.entities, entity.midPointId);
    if (!mid) {
      continue;
    }
    const mPt = { x: mid.xMm, y: mid.yMm };
    const geom = computeThreePointArc(sPt, ePt, mPt);
    const sampled = geom.isCollinear ? [sPt, ePt] : sampleArcPoints(geom, 12);
    edges.push({
      id: entity.id,
      kind: 'arc',
      startPointId: startId,
      endPointId: endId,
      startMm: sPt,
      endMm: ePt,
      arcMidMm: geom.isCollinear ? undefined : mPt,
      forwardPoints: sampled.length >= 2 ? sampled : [sPt, ePt],
    });
  }
  return edges;
}

export function pruneToTwoCore(edges: readonly EdgeRecord[]): EdgeRecord[] {
  const active = new Map<NodeId, EdgeRecord>(edges.map((e) => [e.id, e]));
  let changed = true;
  while (changed) {
    changed = false;
    const degree = new Map<NodeId, number>();
    for (const edge of active.values()) {
      degree.set(edge.startPointId, (degree.get(edge.startPointId) ?? 0) + 1);
      degree.set(edge.endPointId, (degree.get(edge.endPointId) ?? 0) + 1);
    }
    for (const [id, edge] of active.entries()) {
      if ((degree.get(edge.startPointId) ?? 0) <= 1 || (degree.get(edge.endPointId) ?? 0) <= 1) {
        active.delete(id);
        changed = true;
      }
    }
  }
  return [...active.values()];
}

function computeOutgoingAngle(points: readonly Vec2Mm[]): number {
  const p0 = points[0];
  const p1 = points[1] ?? points[points.length - 1];
  if (!p0 || !p1) {
    return 0;
  }
  return Math.atan2(p1.y - p0.y, p1.x - p0.x);
}

function computePolygonMetrics(polygon: readonly Vec2Mm[]): {
  readonly signedArea: number;
  readonly centroidMm: Vec2Mm;
} {
  let doubleArea = 0;
  let cxAcc = 0;
  let cyAcc = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (!a || !b) {
      continue;
    }
    const cross = a.x * b.y - b.x * a.y;
    doubleArea += cross;
    cxAcc += (a.x + b.x) * cross;
    cyAcc += (a.y + b.y) * cross;
  }
  const signedArea = doubleArea / 2;
  if (Math.abs(signedArea) <= 1e-6) {
    return { signedArea: 0, centroidMm: polygon[0] ?? { x: 0, y: 0 } };
  }
  return {
    signedArea,
    centroidMm: {
      x: roundCoordMm(cxAcc / (3 * doubleArea)),
      y: roundCoordMm(cyAcc / (3 * doubleArea)),
    },
  };
}

function buildHalfEdgeGraph(twoCoreEdges: readonly EdgeRecord[]): {
  readonly byId: Map<string, HalfEdge>;
  readonly outgoing: Map<NodeId, HalfEdge[]>;
} {
  const byId = new Map<string, HalfEdge>();
  const outgoing = new Map<NodeId, HalfEdge[]>();

  const pushHalfEdge = (he: HalfEdge): void => {
    byId.set(he.id, he);
    const list = outgoing.get(he.from) ?? [];
    list.push(he);
    outgoing.set(he.from, list);
  };

  for (const edge of twoCoreEdges) {
    const fwdId = `${edge.id}:fwd`;
    const revId = `${edge.id}:rev`;
    const revPoints = [...edge.forwardPoints].reverse();
    pushHalfEdge({
      id: fwdId,
      edgeId: edge.id,
      edge,
      reversed: false,
      from: edge.startPointId,
      to: edge.endPointId,
      outAngle: computeOutgoingAngle(edge.forwardPoints),
      points: edge.forwardPoints,
      twinId: revId,
    });
    pushHalfEdge({
      id: revId,
      edgeId: edge.id,
      edge,
      reversed: true,
      from: edge.endPointId,
      to: edge.startPointId,
      outAngle: computeOutgoingAngle(revPoints),
      points: revPoints,
      twinId: fwdId,
    });
  }

  for (const list of outgoing.values()) {
    list.sort((a, b) => a.outAngle - b.outAngle);
  }
  return { byId, outgoing };
}

function traceFaceWalk(
  startHe: HalfEdge,
  byId: ReadonlyMap<string, HalfEdge>,
  outgoing: ReadonlyMap<NodeId, readonly HalfEdge[]>,
  visitedHalfEdges: Set<string>,
  maxSteps: number,
): readonly HalfEdge[] | null {
  const walk: HalfEdge[] = [];
  let current: HalfEdge | undefined = startHe;
  while (current && !visitedHalfEdges.has(current.id)) {
    visitedHalfEdges.add(current.id);
    walk.push(current);
    if (walk.length > maxSteps) {
      return null;
    }
    const list = outgoing.get(current.to);
    const twin = byId.get(current.twinId);
    if (!list || !twin || list.length === 0) {
      return null;
    }
    const idx = list.indexOf(twin);
    if (idx === -1) {
      return null;
    }
    const nextHe = list[(idx - 1 + list.length) % list.length];
    if (nextHe === startHe) {
      return walk;
    }
    current = nextHe;
  }
  return null;
}

type RawClosedProfile = Omit<ClosedProfile, 'id' | 'index' | 'label'>;

export function extractPolygonProfiles(twoCoreEdges: readonly EdgeRecord[]): {
  readonly profiles: RawClosedProfile[];
  readonly closedEdgeIds: Set<NodeId>;
} {
  const { byId, outgoing } = buildHalfEdgeGraph(twoCoreEdges);
  const visitedHalfEdges = new Set<string>();
  const seenKeys = new Set<string>();
  const profiles: RawClosedProfile[] = [];
  const closedEdgeIds = new Set<NodeId>();
  const maxSteps = byId.size + 1;

  for (const he of byId.values()) {
    if (visitedHalfEdges.has(he.id)) {
      continue;
    }
    const walk = traceFaceWalk(he, byId, outgoing, visitedHalfEdges, maxSteps);
    if (!walk || walk.length < 2) {
      continue;
    }
    const edgeIds = walk.map((item) => item.edgeId);
    if (new Set(edgeIds).size !== edgeIds.length) {
      continue;
    }
    const key = [...edgeIds].sort().join('|');
    if (seenKeys.has(key)) {
      continue;
    }
    const polygonMm: Vec2Mm[] = [];
    const pointIds: NodeId[] = [];
    for (const item of walk) {
      pointIds.push(item.from);
      for (let i = 0; i < item.points.length - 1; i += 1) {
        const pt = item.points[i];
        if (pt) {
          polygonMm.push(pt);
        }
      }
    }
    const metrics = computePolygonMetrics(polygonMm);
    const pathSegments = buildSegmentsFromWalk(
      walk.map((item) => ({
        kind: item.edge.kind,
        startMm: item.edge.startMm,
        endMm: item.edge.endMm,
        midMm: item.edge.arcMidMm,
        reversed: item.reversed,
        entityId: item.edgeId,
      })),
    );
    const exactSignedArea = computeProfileSignedAreaMm2(pathSegments);
    if (exactSignedArea <= 1e-6) {
      continue;
    }
    seenKeys.add(key);
    for (const eid of edgeIds) {
      closedEdgeIds.add(eid);
    }
    profiles.push({
      kind: 'polygon',
      entityIds: edgeIds,
      pointIds,
      polygonMm,
      startMm: pathSegments.startMm,
      segmentsMm: pathSegments.segmentsMm,
      areaMm2: roundCoordMm(exactSignedArea),
      centroidMm: metrics.centroidMm,
    });
  }
  return { profiles, closedEdgeIds };
}

function extractCircleProfiles(sketch: SketchNode): RawClosedProfile[] {
  const circles: RawClosedProfile[] = [];
  for (const entity of Object.values(sketch.entities)) {
    if (
      entity.kind !== 'circle' ||
      entity.construction ||
      entity.reference ||
      entity.diameterMm <= 0
    ) {
      continue;
    }
    const center = getPointEntity(sketch.entities, entity.centerPointId);
    if (!center) {
      continue;
    }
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

function buildFullDegreeMap(edges: readonly EdgeRecord[]): Map<NodeId, number> {
  const degree = new Map<NodeId, number>();
  for (const edge of edges) {
    degree.set(edge.startPointId, (degree.get(edge.startPointId) ?? 0) + 1);
    degree.set(edge.endPointId, (degree.get(edge.endPointId) ?? 0) + 1);
  }
  return degree;
}

function collectOpenComponent(
  seed: EdgeRecord,
  pointToOpenEdges: ReadonlyMap<NodeId, readonly EdgeRecord[]>,
  visited: Set<NodeId>,
): { readonly compEdges: EdgeRecord[]; readonly compPoints: Set<NodeId> } {
  const compEdges: EdgeRecord[] = [];
  const compPoints = new Set<NodeId>();
  const queue: EdgeRecord[] = [seed];
  visited.add(seed.id);

  while (queue.length > 0) {
    const curr = queue.shift();
    if (!curr) {
      continue;
    }
    compEdges.push(curr);
    compPoints.add(curr.startPointId);
    compPoints.add(curr.endPointId);
    for (const ptId of [curr.startPointId, curr.endPointId]) {
      for (const neighbor of pointToOpenEdges.get(ptId) ?? []) {
        if (!visited.has(neighbor.id)) {
          visited.add(neighbor.id);
          queue.push(neighbor);
        }
      }
    }
  }
  return { compEdges, compPoints };
}

function extractOpenPaths(
  edges: readonly EdgeRecord[],
  closedEdgeIds: ReadonlySet<NodeId>,
): OpenPath[] {
  const openEdges = edges.filter((e) => !closedEdgeIds.has(e.id));
  if (openEdges.length === 0) {
    return [];
  }
  const fullDegree = buildFullDegreeMap(edges);
  const pointToOpenEdges = new Map<NodeId, EdgeRecord[]>();
  for (const edge of openEdges) {
    for (const ptId of [edge.startPointId, edge.endPointId]) {
      const list = pointToOpenEdges.get(ptId) ?? [];
      list.push(edge);
      pointToOpenEdges.set(ptId, list);
    }
  }

  const visited = new Set<NodeId>();
  const paths: OpenPath[] = [];
  let arcIndex = 0;
  let openIndex = 0;

  for (const seed of openEdges) {
    if (visited.has(seed.id)) {
      continue;
    }
    const { compEdges, compPoints } = collectOpenComponent(seed, pointToOpenEdges, visited);
    const allArcs = compEdges.every((e) => e.kind === 'arc');
    const allLines = compEdges.every((e) => e.kind === 'line');
    const kind: OpenPath['kind'] = allArcs ? 'arc' : allLines ? 'line-chain' : 'mixed';
    const openEndPointIds = [...compPoints].filter((ptId) => (fullDegree.get(ptId) ?? 0) === 1);

    if (kind === 'arc') {
      arcIndex += 1;
      paths.push({
        id: `open-arc-${String(arcIndex)}`,
        kind,
        entityIds: compEdges.map((e) => e.id),
        pointIds: [...compPoints],
        openEndPointIds,
        tag: 'open path',
        displayLabel: `Arc ${String(arcIndex)} · open path`,
        statusLabel: 'open path',
      });
    } else {
      openIndex += 1;
      const count = openEndPointIds.length;
      const label =
        count === 1 ? 'Shape is open · 1 open end' : `Shape is open · ${String(count)} open ends`;
      paths.push({
        id: `open-path-${String(openIndex)}`,
        kind,
        entityIds: compEdges.map((e) => e.id),
        pointIds: [...compPoints],
        openEndPointIds,
        tag: 'open end',
        displayLabel: label,
        statusLabel: label,
      });
    }
  }
  return paths;
}

/** Detects closed profiles and open paths/ends in a SketchNode. */
export function detectSketchProfiles(sketch: SketchNode): SketchTopologyAnalysis {
  const edges = collectEdges(sketch);
  const twoCore = pruneToTwoCore(edges);
  const { profiles: polygonProfiles, closedEdgeIds } = extractPolygonProfiles(twoCore);
  const circleProfiles = extractCircleProfiles(sketch);

  const combined = [...polygonProfiles, ...circleProfiles].sort((a, b) =>
    (a.entityIds[0] ?? '').localeCompare(b.entityIds[0] ?? ''),
  );
  const profiles: ClosedProfile[] = combined.map((item, idx) => ({
    ...item,
    id: `profile-${String(idx + 1)}`,
    index: idx + 1,
    label: `Profile ${String(idx + 1)} · closed`,
  }));

  const openPaths = extractOpenPaths(edges, closedEdgeIds);
  const openChainEnds = new Set<NodeId>();
  for (const path of openPaths) {
    if (path.kind !== 'arc') {
      for (const endId of path.openEndPointIds) {
        openChainEnds.add(endId);
      }
    }
  }
  const openEndPointIds = [...openChainEnds];
  const openShapeStatus =
    openEndPointIds.length === 0
      ? null
      : openEndPointIds.length === 1
        ? 'Shape is open · 1 open end'
        : `Shape is open · ${String(openEndPointIds.length)} open ends`;

  return { profiles, openPaths, openEndPointIds, openShapeStatus };
}

/** Returns partner open end point IDs in the same open path as pointId. */
export function findPartnerOpenEnds(sketch: SketchNode, pointId: NodeId): readonly NodeId[] {
  const path = detectSketchProfiles(sketch).openPaths.find((p) =>
    p.openEndPointIds.includes(pointId),
  );
  return path ? path.openEndPointIds.filter((id) => id !== pointId) : [];
}

/** Collects sketch dimensions referencing pointId directly or via an incident line/arc. */
export function collectIncidentDimensionsForPoint(
  sketch: SketchNode,
  pointId: NodeId,
): readonly SketchDimension[] {
  const incident = new Set<NodeId>([pointId]);
  for (const entity of Object.values(sketch.entities)) {
    if (
      (entity.kind === 'line' || entity.kind === 'arc') &&
      (entity.startPointId === pointId || entity.endPointId === pointId)
    ) {
      incident.add(entity.id);
    }
  }
  return Object.values(sketch.dimensions).filter((dim) =>
    dim.entityIds.some((eid) => incident.has(eid)),
  );
}

/** Computes the exact length of a line entity if both endpoints exist. */
export function measureSketchLineLengthMm(sketch: SketchNode, lineId: NodeId): number | null {
  const line = sketch.entities[lineId];
  if (line?.kind !== 'line') return null;
  const start = getPointEntity(sketch.entities, line.startPointId);
  const end = getPointEntity(sketch.entities, line.endPointId);
  return start && end
    ? roundCoordMm(distanceMm({ x: start.xMm, y: start.yMm }, { x: end.xMm, y: end.yMm }))
    : null;
}
