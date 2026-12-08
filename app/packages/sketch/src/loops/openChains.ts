import type { NodeId, SketchNode, Vec2Mm } from '@3da/core';
import {
  collectEdges,
  extractPolygonProfiles,
  pruneToTwoCore,
  type EdgeRecord,
} from './detectLoops';
import {
  buildSegmentsFromWalk,
  type ProfileSegmentMm,
  type WalkSegmentEdge,
} from './profileSegments';

export type OpenChainPathMm = {
  readonly id: NodeId;
  readonly pointsMm: readonly Vec2Mm[];
  readonly startMm: Vec2Mm;
  readonly segmentsMm: readonly ProfileSegmentMm[];
  readonly entityIds?: readonly NodeId[] | undefined;
};

function buildOpenChainPointMap(open: readonly EdgeRecord[]): Map<NodeId, EdgeRecord[]> {
  const byPoint = new Map<NodeId, EdgeRecord[]>();
  for (const e of open) {
    for (const p of [e.startPointId, e.endPointId]) {
      const list = byPoint.get(p) ?? [];
      list.push(e);
      byPoint.set(p, list);
    }
  }
  return byPoint;
}

/**
 * Ordered paths (mm) for every simple open chain in a sketch: the edges that are not part of a
 * closed profile, walked end to end with both sampled `pointsMm` and analytic `segmentsMm`.
 */
export function detectOpenChainPaths(sketch: SketchNode): readonly OpenChainPathMm[] {
  const edges = collectEdges(sketch);
  const twoCore = pruneToTwoCore(edges);
  const { closedEdgeIds } = extractPolygonProfiles(twoCore);
  const open = edges.filter((e) => !closedEdgeIds.has(e.id));
  const byPoint = buildOpenChainPointMap(open);
  const used = new Set<NodeId>();
  const chains: OpenChainPathMm[] = [];
  const degree = (p: NodeId): number => byPoint.get(p)?.length ?? 0;

  const walk = (startPoint: NodeId, first: EdgeRecord): OpenChainPathMm | null => {
    const pts: Vec2Mm[] = [];
    const walkEdges: WalkSegmentEdge[] = [];
    const entityIds: NodeId[] = [];
    let at = startPoint;
    let edge: EdgeRecord | undefined = first;
    while (edge && !used.has(edge.id)) {
      used.add(edge.id);
      entityIds.push(edge.id);
      const forward = edge.startPointId === at;
      const seg = forward ? edge.forwardPoints : [...edge.forwardPoints].reverse();
      pts.push(...(pts.length === 0 ? seg : seg.slice(1)));
      walkEdges.push({
        kind: edge.kind,
        startMm: edge.startMm,
        endMm: edge.endMm,
        midMm: edge.arcMidMm,
        ...(edge.kind === 'spline' ? { pointsMm: edge.forwardPoints } : {}),
        reversed: !forward,
      });
      at = forward ? edge.endPointId : edge.startPointId;
      if (degree(at) !== 2) break;
      edge = (byPoint.get(at) ?? []).find((e) => !used.has(e.id));
    }
    const built = buildSegmentsFromWalk(walkEdges);
    if (pts.length < 2 || !built.startMm) return null;
    const id = `curve:${entityIds[0] ?? String(chains.length)}`;
    return {
      id,
      pointsMm: pts,
      startMm: built.startMm,
      segmentsMm: built.segmentsMm,
      entityIds,
    };
  };

  for (const p of [...byPoint.keys()].filter((pt) => degree(pt) !== 2)) {
    for (const e of byPoint.get(p) ?? []) {
      if (!used.has(e.id)) {
        const chain = walk(p, e);
        if (chain) chains.push(chain);
      }
    }
  }
  for (const e of open) {
    if (!used.has(e.id)) {
      const chain = walk(e.startPointId, e);
      if (chain) chains.push(chain);
    }
  }
  return chains;
}

/**
 * Ordered polylines (mm) for every simple open chain in a sketch (arcs sampled).
 * Used by Extrude on an open sketch (DESIGN.md §8: a surface at 0 mm, a solid with a thickness).
 */
export function detectOpenChainPolylinesMm(sketch: SketchNode): readonly (readonly Vec2Mm[])[] {
  return detectOpenChainPaths(sketch).map((c) => c.pointsMm);
}

/**
 * Pickable edge/curve paths in a sketch: open chains (`detectOpenChainPaths`) plus each
 * individual edge belonging to closed loops (`id === entity.id`) so Part Extrude `Edges` can pick
 * edges from closed or open sketches alike.
 */
export function detectSketchEdgePaths(sketch: SketchNode): readonly OpenChainPathMm[] {
  const openChains = detectOpenChainPaths(sketch);
  const edges = collectEdges(sketch);
  const twoCore = pruneToTwoCore(edges);
  const { closedEdgeIds } = extractPolygonProfiles(twoCore);
  if (closedEdgeIds.size === 0) return openChains;
  const closedEdges: OpenChainPathMm[] = [];
  for (const edge of edges) {
    if (!closedEdgeIds.has(edge.id) || edge.forwardPoints.length < 2) continue;
    const built = buildSegmentsFromWalk([
      {
        kind: edge.kind,
        startMm: edge.startMm,
        endMm: edge.endMm,
        midMm: edge.arcMidMm,
        ...(edge.kind === 'spline' ? { pointsMm: edge.forwardPoints } : {}),
        reversed: false,
      },
    ]);
    if (!built.startMm) continue;
    closedEdges.push({
      id: edge.id,
      pointsMm: edge.forwardPoints,
      startMm: built.startMm,
      segmentsMm: built.segmentsMm,
      entityIds: [edge.id],
    });
  }
  return [...openChains, ...closedEdges];
}
