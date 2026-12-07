import {
  getSketchLayers,
  resolveEntityLayer,
  type NodeId,
  type SketchEntity,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import { DEFAULT_ENTITY_PICK_RADIUS_PX, computeThreePointArc, distanceMm } from '@3da/sketch';
import { flattenArcMm, flattenCircleMm, flattenSplineControlPoints } from './splineFlatten';
import {
  STROKE_FLATTEN_TOLERANCE_MM,
  STROKE_JOIN_TOLERANCE_MM,
  type SketchPathChain,
} from './strokeOutlineTypes';

type OpenPiece = {
  readonly entityId: NodeId;
  readonly layerId: NodeId;
  readonly pointsMm: readonly Vec2Mm[];
};

type WalkPiece = OpenPiece & {
  readonly startCluster: number;
  readonly endCluster: number;
};

type WalkStep = {
  readonly pieceIdx: number;
  readonly reversed: boolean;
};

const MIN_PIECE_LEN_MM = 1e-9;

function pointPosMm(sketch: SketchNode, id: NodeId): Vec2Mm | null {
  const ent = sketch.entities[id];
  return ent?.kind === 'point' ? { x: ent.xMm, y: ent.yMm } : null;
}

function readSplineControls(sketch: SketchNode, ids: readonly NodeId[]): Vec2Mm[] | null {
  const controls: Vec2Mm[] = [];
  for (const id of ids) {
    const pt = pointPosMm(sketch, id);
    if (pt) controls.push(pt);
  }
  return controls.length >= 2 ? controls : null;
}

function dropClosingDuplicate(pts: readonly Vec2Mm[], tolMm: number): readonly Vec2Mm[] {
  if (pts.length < 2) return pts;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (first && last && distanceMm(first, last) <= tolMm) {
    return pts.slice(0, -1);
  }
  return pts;
}

function extractStandaloneAndOpenPieces(
  sketch: SketchNode,
  toleranceMm: number,
  joinToleranceMm: number,
): { readonly standalone: SketchPathChain[]; readonly openPieces: OpenPiece[] } {
  const standalone: SketchPathChain[] = [];
  const openPieces: OpenPiece[] = [];
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind === 'point' || entity.construction || entity.reference) continue;
    const layerId = resolveEntityLayer(sketch, entity).id;
    if (entity.kind === 'circle') {
      const center = pointPosMm(sketch, entity.centerPointId);
      if (!center || entity.diameterMm <= 0) continue;
      const pts = dropClosingDuplicate(
        flattenCircleMm(center, entity.diameterMm / 2, toleranceMm),
        1e-6,
      );
      if (pts.length >= 3) {
        standalone.push({
          id: entity.id,
          entityIds: [entity.id],
          pointsMm: pts,
          closed: true,
          layerId,
        });
      }
      continue;
    }
    const piece = flattenNonCircleEntity(sketch, entity, layerId, toleranceMm);
    if (!piece) continue;
    if (entity.kind === 'spline' && piece.pointsMm.length >= 4) {
      const first = piece.pointsMm[0];
      const last = piece.pointsMm[piece.pointsMm.length - 1];
      if (first && last && distanceMm(first, last) <= joinToleranceMm) {
        standalone.push({
          id: entity.id,
          entityIds: [entity.id],
          pointsMm: dropClosingDuplicate(piece.pointsMm, joinToleranceMm),
          closed: true,
          layerId,
        });
        continue;
      }
    }
    openPieces.push(piece);
  }
  return { standalone, openPieces };
}

function flattenNonCircleEntity(
  sketch: SketchNode,
  entity: Exclude<SketchEntity, { kind: 'point' | 'circle' }>,
  layerId: NodeId,
  toleranceMm: number,
): OpenPiece | null {
  if (entity.kind === 'line') {
    const start = pointPosMm(sketch, entity.startPointId);
    const end = pointPosMm(sketch, entity.endPointId);
    if (!start || !end || distanceMm(start, end) <= MIN_PIECE_LEN_MM) return null;
    return { entityId: entity.id, layerId, pointsMm: [start, end] };
  }
  if (entity.kind === 'arc') {
    const start = pointPosMm(sketch, entity.startPointId);
    const end = pointPosMm(sketch, entity.endPointId);
    const mid = pointPosMm(sketch, entity.midPointId);
    if (!start || !end || !mid) return null;
    const geom = computeThreePointArc(start, end, mid);
    const pts =
      !geom.isCollinear && geom.radiusMm > 1e-6
        ? flattenArcMm(start, geom.centerMm, geom.radiusMm, end, geom.ccw, toleranceMm)
        : [start, end];
    return pts.length >= 2 ? { entityId: entity.id, layerId, pointsMm: pts } : null;
  }
  if (entity.kind === 'ellipse') {
    return null;
  }
  const controls = readSplineControls(sketch, entity.controlPointIds);
  if (!controls) return null;
  const pts = flattenSplineControlPoints(controls, toleranceMm);
  return pts.length >= 2 ? { entityId: entity.id, layerId, pointsMm: pts } : null;
}

function clusterEndpoints(
  pieces: readonly OpenPiece[],
  joinToleranceMm: number,
): {
  readonly walkPieces: WalkPiece[];
  readonly clusterOrder: number[];
  readonly adj: Map<number, number[]>;
} {
  const endpoints: Vec2Mm[] = [];
  for (const p of pieces) {
    const first = p.pointsMm[0];
    const last = p.pointsMm[p.pointsMm.length - 1];
    if (first && last) endpoints.push(first, last);
  }
  const parent = endpoints.map((_, i) => i);
  const find = (x: number): number => {
    let cur = x;
    while (parent[cur] !== cur) {
      const next = parent[cur] ?? cur;
      parent[cur] = parent[next] ?? next;
      cur = next;
    }
    return cur;
  };
  for (let i = 0; i < endpoints.length; i += 1) {
    const a = endpoints[i];
    if (!a) continue;
    for (let j = i + 1; j < endpoints.length; j += 1) {
      const b = endpoints[j];
      if (b && distanceMm(a, b) <= joinToleranceMm) {
        const ra = find(i);
        const rb = find(j);
        if (ra !== rb) parent[rb] = ra;
      }
    }
  }
  const adj = new Map<number, number[]>();
  const clusterOrder: number[] = [];
  const register = (clusterId: number, pieceIdx: number): void => {
    let list = adj.get(clusterId);
    if (!list) {
      list = [];
      adj.set(clusterId, list);
      clusterOrder.push(clusterId);
    }
    list.push(pieceIdx);
  };
  const walkPieces: WalkPiece[] = pieces.map((p, idx) => {
    const startCluster = find(idx * 2);
    const endCluster = find(idx * 2 + 1);
    register(startCluster, idx);
    register(endCluster, idx);
    return { ...p, startCluster, endCluster };
  });
  return { walkPieces, clusterOrder, adj };
}

function walkFrom(
  startCluster: number,
  firstPieceIdx: number,
  walkPieces: readonly WalkPiece[],
  adj: ReadonlyMap<number, readonly number[]>,
  used: boolean[],
): SketchPathChain | null {
  if (used[firstPieceIdx]) return null;
  const steps: WalkStep[] = [];
  let currentCluster = startCluster;
  let nextPieceIdx: number | undefined = firstPieceIdx;
  while (nextPieceIdx !== undefined && !used[nextPieceIdx]) {
    const piece = walkPieces[nextPieceIdx];
    if (!piece) break;
    used[nextPieceIdx] = true;
    const reversed = piece.startCluster !== currentCluster;
    steps.push({ pieceIdx: nextPieceIdx, reversed });
    currentCluster = reversed ? piece.startCluster : piece.endCluster;
    if (currentCluster === startCluster) break;
    const incident = adj.get(currentCluster) ?? [];
    if (incident.length !== 2) break;
    nextPieceIdx = incident.find((idx) => !used[idx]);
  }
  return assembleChain(steps, walkPieces, currentCluster === startCluster);
}

function assembleChain(
  steps: readonly WalkStep[],
  walkPieces: readonly WalkPiece[],
  clusterClosed: boolean,
): SketchPathChain | null {
  const firstStep = steps[0];
  if (!firstStep) return null;
  const firstPiece = walkPieces[firstStep.pieceIdx];
  if (!firstPiece) return null;
  const entityIds: NodeId[] = [];
  const points: Vec2Mm[] = [];
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    if (!step) continue;
    const piece = walkPieces[step.pieceIdx];
    if (!piece) continue;
    entityIds.push(piece.entityId);
    const ordered = step.reversed ? [...piece.pointsMm].reverse() : piece.pointsMm;
    points.push(...(i === 0 ? ordered : ordered.slice(1)));
  }
  const closed = clusterClosed && points.length >= 4;
  const finalPoints = closed ? points.slice(0, -1) : points;
  if (finalPoints.length < (closed ? 3 : 2)) return null;
  return {
    id: [...entityIds].sort().join('|'),
    entityIds,
    pointsMm: finalPoints,
    closed,
    layerId: firstPiece.layerId,
  };
}

/**
 * Extracts flattened open and closed chains from a sketch by joining non-construction,
 * non-reference entities end-to-end within `joinToleranceMm`.
 */
export function extractSketchChains(
  sketch: SketchNode,
  toleranceMm = STROKE_FLATTEN_TOLERANCE_MM,
  joinToleranceMm = STROKE_JOIN_TOLERANCE_MM,
): readonly SketchPathChain[] {
  const { standalone, openPieces } = extractStandaloneAndOpenPieces(
    sketch,
    toleranceMm,
    joinToleranceMm,
  );
  if (openPieces.length === 0) return standalone;
  const { walkPieces, clusterOrder, adj } = clusterEndpoints(openPieces, joinToleranceMm);
  const used = new Array<boolean>(walkPieces.length).fill(false);
  const chained: SketchPathChain[] = [];
  for (const clusterId of clusterOrder) {
    const incident = adj.get(clusterId) ?? [];
    if (incident.length === 2) continue;
    for (const pieceIdx of incident) {
      const chain = walkFrom(clusterId, pieceIdx, walkPieces, adj, used);
      if (chain) chained.push(chain);
    }
  }
  for (let idx = 0; idx < walkPieces.length; idx += 1) {
    const piece = walkPieces[idx];
    if (!piece || used[idx]) continue;
    const chain = walkFrom(piece.startCluster, idx, walkPieces, adj, used);
    if (chain) chained.push(chain);
  }
  return [...chained, ...standalone];
}

function pointToSegmentDistMm(pt: Vec2Mm, a: Vec2Mm, b: Vec2Mm): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return distanceMm(pt, a);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
  return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
}

function distanceToChainMm(pt: Vec2Mm, chain: SketchPathChain): number {
  const pts = chain.pointsMm;
  let best = Infinity;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a && b) best = Math.min(best, pointToSegmentDistMm(pt, a, b));
  }
  if (chain.closed && pts.length >= 2) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (first && last) best = Math.min(best, pointToSegmentDistMm(pt, last, first));
  }
  return best;
}

/** Finds the closest chain under `pointMm` within `pickRadiusPx` in screen pixels. */
export function findChainAtPoint(
  chains: readonly SketchPathChain[],
  pointMm: Vec2Mm,
  viewScalePxPerMm: number,
  pickRadiusPx = DEFAULT_ENTITY_PICK_RADIUS_PX,
): SketchPathChain | null {
  const maxDistMm = pickRadiusPx / Math.max(viewScalePxPerMm, 1e-6);
  let bestChain: SketchPathChain | null = null;
  let bestDist = maxDistMm;
  for (const chain of chains) {
    const d = distanceToChainMm(pointMm, chain);
    if (d <= bestDist) {
      bestDist = d;
      bestChain = chain;
    }
  }
  return bestChain;
}

/** Formats the Stroke to outline panel subtitle (`N path(s) · <first layer>` or `0 paths`). */
export function formatStrokeOutlineSubtitle(
  sketch: SketchNode,
  pickedChains: readonly SketchPathChain[],
): string {
  const first = pickedChains[0];
  if (!first) return '0 paths';
  const countLabel = pickedChains.length === 1 ? '1 path' : `${String(pickedChains.length)} paths`;
  const layers = getSketchLayers(sketch);
  const layerName = layers.find((l) => l.id === first.layerId)?.name ?? layers[0]?.name ?? 'Cut';
  return `${countLabel} · ${layerName}`;
}
