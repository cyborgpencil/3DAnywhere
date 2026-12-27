import { isContainerNode, type DocumentNode, type NodeId, type ProjectDocument } from '@3da/core';

/**
 * Returns a copy of `doc` with all reference ScanNodes, their parent references, and any
 * selection sets or RE features tied to them removed. Parts solids, sketches, and history stay.
 */
export function stripReferenceScansFromDocument(doc: ProjectDocument): ProjectDocument {
  const scanIds = new Set<NodeId>();
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'scan') scanIds.add(node.id);
  }
  if (scanIds.size === 0) return doc;
  const nextNodes: Record<NodeId, DocumentNode> = {};
  for (const [id, node] of Object.entries(doc.nodes)) {
    if (scanIds.has(id)) continue;
    if (isContainerNode(node) && node.childIds.some((cid) => scanIds.has(cid))) {
      nextNodes[id] = {
        ...node,
        childIds: node.childIds.filter((cid) => !scanIds.has(cid)),
      };
    } else {
      nextNodes[id] = node;
    }
  }
  const nextScanRe = doc.scanRe
    ? {
        ...doc.scanRe,
        selections: doc.scanRe.selections?.filter((sel) => !scanIds.has(sel.scanId)),
        features: doc.scanRe.features?.filter((feat) => !scanIds.has(feat.scanId)),
      }
    : undefined;
  return {
    ...doc,
    nodes: nextNodes,
    ...(nextScanRe ? { scanRe: nextScanRe } : {}),
  };
}
