import type { NodeId, SketchNode, Vec2Mm } from '@3da/core';
import {
  collectEdges,
  extractPolygonProfiles,
  pruneToTwoCore,
  type EdgeRecord,
} from './detectLoops';

/**
 * Ordered polylines (mm) for every simple open chain in a sketch: the edges that are not part of a
 * closed profile, walked end to end (arcs sampled). Branching chains are split at the branch point.
 * Used by Extrude on an open sketch (DESIGN.md §8: a surface at 0 mm, a solid with a thickness).
 */
export function detectOpenChainPolylinesMm(sketch: SketchNode): readonly (readonly Vec2Mm[])[] {
  const edges = collectEdges(sketch);
  const twoCore = pruneToTwoCore(edges);
  const { closedEdgeIds } = extractPolygonProfiles(twoCore);
  const open = edges.filter((e) => !closedEdgeIds.has(e.id));
  const byPoint = new Map<NodeId, EdgeRecord[]>();
  for (const e of open) {
    for (const p of [e.startPointId, e.endPointId]) {
      const list = byPoint.get(p) ?? [];
      list.push(e);
      byPoint.set(p, list);
    }
  }
  const used = new Set<NodeId>();
  const chains: Vec2Mm[][] = [];
  const degree = (p: NodeId): number => byPoint.get(p)?.length ?? 0;
  const walk = (startPoint: NodeId, first: EdgeRecord): Vec2Mm[] => {
    const pts: Vec2Mm[] = [];
    let at = startPoint;
    let edge: EdgeRecord | undefined = first;
    while (edge && !used.has(edge.id)) {
      used.add(edge.id);
      const forward = edge.startPointId === at;
      const seg = forward ? edge.forwardPoints : [...edge.forwardPoints].reverse();
      pts.push(...(pts.length === 0 ? seg : seg.slice(1)));
      at = forward ? edge.endPointId : edge.startPointId;
      if (degree(at) !== 2) break;
      edge = (byPoint.get(at) ?? []).find((e) => !used.has(e.id));
    }
    return pts;
  };
  // Start from chain ends (degree 1) and branch points first, then any leftover loops.
  const starts = [...byPoint.keys()].filter((p) => degree(p) !== 2);
  for (const p of starts) {
    for (const e of byPoint.get(p) ?? []) {
      if (!used.has(e.id)) chains.push(walk(p, e));
    }
  }
  for (const e of open) {
    if (!used.has(e.id)) chains.push(walk(e.startPointId, e));
  }
  return chains.filter((c) => c.length >= 2);
}
