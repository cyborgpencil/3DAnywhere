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
