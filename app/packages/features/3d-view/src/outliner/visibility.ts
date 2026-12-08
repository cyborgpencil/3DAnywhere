import type { NodeId, ProjectDocument } from '@3da/core';

export function isNodeShown(doc: ProjectDocument, nodeId: NodeId): boolean {
  let current = doc.nodes[nodeId];
  const seen = new Set<NodeId>();
  while (current) {
    if (!current.visible) {
      return false;
    }
    if (current.parentId === null || seen.has(current.id)) {
      return true;
    }
    seen.add(current.id);
    current = doc.nodes[current.parentId];
  }
  return false;
}

/** True when any ancestor container of `nodeId` has `visible: false` (parent override). */
export function isParentHidden(doc: ProjectDocument, nodeId: NodeId): boolean {
  const node = doc.nodes[nodeId];
  if (!node || node.parentId === null) return false;
  return !isNodeShown(doc, node.parentId);
}

/** True when any node in `doc` has `visible: false`. */
export function hasHiddenNodes(doc: ProjectDocument): boolean {
  return Object.values(doc.nodes).some((node) => !node.visible);
}

/** True when any active (non-suppressed) Part feature in `doc` references `sketchId`. */
export function isSketchConsumed(doc: ProjectDocument, sketchId: NodeId): boolean {
  return Object.values(doc.nodes).some(
    (node) =>
      node.kind === 'component' &&
      node.features.some(
        (feature) => !feature.suppressed && 'sketchId' in feature && feature.sketchId === sketchId,
      ),
  );
}
