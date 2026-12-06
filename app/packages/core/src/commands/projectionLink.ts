import type { NodeId } from '../document/ids';
import type { SketchNode } from '../document/types';

export type BreakLinkTargets = {
  readonly lineIds: readonly NodeId[];
  readonly pointIds: readonly NodeId[];
};

/**
 * Resolves linked projected lines (and their endpoints) touched by `entityIds`.
 * A selected endpoint of a linked line counts for that line. Points still used by
 * another linked line outside the selection are preserved.
 */
export function findBreakLinkTargets(
  sketch: Pick<SketchNode, 'entities'>,
  entityIds: readonly NodeId[],
): BreakLinkTargets {
  const wanted = new Set(entityIds);
  const lineSet = new Set<NodeId>();
  const pointSet = new Set<NodeId>();
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind !== 'line' || ent.projectedFrom === undefined) continue;
    if (wanted.has(ent.id) || wanted.has(ent.startPointId) || wanted.has(ent.endPointId)) {
      lineSet.add(ent.id);
      pointSet.add(ent.startPointId);
      pointSet.add(ent.endPointId);
    }
  }
  for (const id of wanted) {
    const ent = sketch.entities[id];
    if (ent?.kind === 'point' && ent.projectedFrom !== undefined) {
      pointSet.add(id);
    }
  }
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind === 'line' && ent.projectedFrom !== undefined && !lineSet.has(ent.id)) {
      pointSet.delete(ent.startPointId);
      pointSet.delete(ent.endPointId);
    }
  }
  return { lineIds: [...lineSet], pointIds: [...pointSet] };
}
