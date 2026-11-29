import type { NodeId, SketchNode } from '@3da/core';

/**
 * Builds a canonical point-ID map uniting points joined by `coincident` constraints
 * so loop detection treats constrained-coincident endpoints as topologically connected.
 */
export function buildCoincidentPointMap(sketch: SketchNode): ReadonlyMap<NodeId, NodeId> {
  const parent = new Map<NodeId, NodeId>();
  const find = (id: NodeId): NodeId => {
    const p = parent.get(id);
    if (p === undefined || p === id) {
      return id;
    }
    const root = find(p);
    parent.set(id, root);
    return root;
  };
  const union = (a: NodeId, b: NodeId): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      if (ra < rb) {
        parent.set(rb, ra);
      } else {
        parent.set(ra, rb);
      }
    }
  };

  for (const constraint of Object.values(sketch.constraints)) {
    if (constraint.kind !== 'coincident' || constraint.entityIds.length < 2) {
      continue;
    }
    const aId = constraint.entityIds[0];
    const bId = constraint.entityIds[1];
    if (
      aId &&
      bId &&
      sketch.entities[aId]?.kind === 'point' &&
      sketch.entities[bId]?.kind === 'point'
    ) {
      union(aId, bId);
    }
  }

  const canonical = new Map<NodeId, NodeId>();
  for (const id of parent.keys()) {
    canonical.set(id, find(id));
  }
  return canonical;
}
