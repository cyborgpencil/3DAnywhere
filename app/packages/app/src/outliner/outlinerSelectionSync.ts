import type { BodyNode, NodeId, ProjectDocument } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';

export type ResolveViewportSelectionInput = {
  readonly doc: ProjectDocument;
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly pickedSketchIds?: ReadonlySet<string> | undefined;
  readonly sketchEntityIds?: readonly string[] | undefined;
};

function findBodyBySourceFeatureId(doc: ProjectDocument, featureId: string): BodyNode | undefined {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId === featureId) {
      return node;
    }
  }
  return undefined;
}

function resolveBodyIdFromRef(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  ref: ModelSelectionRef,
): NodeId | null {
  const solid = solids.find((item) => item.handleId === ref.handleId);
  if (solid?.bodyId && doc.nodes[solid.bodyId]?.kind === 'body') {
    return solid.bodyId;
  }
  if (solid?.featureId) {
    const byFeature = findBodyBySourceFeatureId(doc, solid.featureId);
    if (byFeature) return byFeature.id;
  }
  if (ref.handleId.startsWith('mesh:')) {
    const meshBodyId = ref.handleId.slice(5);
    if (doc.nodes[meshBodyId]?.kind === 'body') return meshBodyId;
  }
  if (ref.kind === 'body' && doc.nodes[ref.handleId]?.kind === 'body') {
    return ref.handleId;
  }
  return findBodyBySourceFeatureId(doc, ref.handleId)?.id ?? null;
}

/**
 * Resolves viewport selection (`selectedSolids`, picked ghost sketches, and active sketch
 * entities) into deduplicated Outliner `NodeId`s in selection order.
 */
export function resolveViewportSelectedOutlinerIds(input: ResolveViewportSelectionInput): NodeId[] {
  const { doc, solids, selectedSolids, pickedSketchIds, sketchEntityIds } = input;
  const result: NodeId[] = [];
  const seen = new Set<NodeId>();
  const add = (id: NodeId | null | undefined): void => {
    if (!id || seen.has(id) || !doc.nodes[id]) return;
    seen.add(id);
    result.push(id);
  };

  for (const ref of selectedSolids) {
    if (ref.kind === 'sketch') {
      const sketchId =
        ref.sketchId ?? (ref.handleId.startsWith('sketch:') ? ref.handleId.slice(7) : null);
      if (sketchId && doc.nodes[sketchId]?.kind === 'sketch') {
        add(sketchId);
      }
      continue;
    }
    add(resolveBodyIdFromRef(doc, solids, ref));
  }

  if (pickedSketchIds) {
    for (const sketchId of pickedSketchIds) {
      if (doc.nodes[sketchId]?.kind === 'sketch') {
        add(sketchId);
      }
    }
  }

  if (
    doc.activeSketchId &&
    sketchEntityIds &&
    sketchEntityIds.length > 0 &&
    doc.nodes[doc.activeSketchId]?.kind === 'sketch'
  ) {
    add(doc.activeSketchId);
  }

  return result;
}

/** Finds the renderable `WorldSolidMesh` corresponding to an Outliner `BodyNode`. */
export function findSolidForOutlinerBody(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  bodyId: NodeId,
): WorldSolidMesh | undefined {
  const node = doc.nodes[bodyId];
  if (node?.kind !== 'body') return undefined;
  return (
    solids.find((item) => item.bodyId === bodyId) ??
    (node.sourceFeatureId
      ? solids.find((item) => item.featureId === node.sourceFeatureId)
      : undefined) ??
    solids.find((item) => item.handleId === `mesh:${bodyId}` || item.handleId === bodyId)
  );
}

/** Collects all ancestor container IDs above `nodeIds` (cycle-safe) so collapsed parents can expand. */
export function collectAncestorContainerIds(
  doc: ProjectDocument,
  nodeIds: readonly NodeId[],
): Set<NodeId> {
  const ancestors = new Set<NodeId>();
  for (const startId of nodeIds) {
    const visited = new Set<NodeId>([startId]);
    let cur = doc.nodes[startId]?.parentId ?? null;
    while (cur !== null && !visited.has(cur)) {
      visited.add(cur);
      const parent = doc.nodes[cur];
      if (!parent) break;
      ancestors.add(cur);
      cur = parent.parentId;
    }
  }
  return ancestors;
}
