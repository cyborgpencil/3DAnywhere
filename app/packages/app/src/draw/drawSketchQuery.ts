import { find2DFolder, isContainerNode, type NodeId, type ProjectDocument } from '@3da/core';

function collectNestedSketchIds(
  doc: ProjectDocument,
  rootContainerId: NodeId,
  seen: Set<NodeId>,
  out: NodeId[],
): void {
  const stack: NodeId[] = [rootContainerId];
  const visitedContainers = new Set<NodeId>();
  while (stack.length > 0) {
    const cid = stack.pop();
    if (!cid || visitedContainers.has(cid)) continue;
    visitedContainers.add(cid);
    const container = doc.nodes[cid];
    if (!container || !isContainerNode(container)) continue;
    for (const childId of container.childIds) {
      const child = doc.nodes[childId];
      if (!child) continue;
      if (child.kind === 'sketch') {
        if (!seen.has(child.id)) {
          seen.add(child.id);
          out.push(child.id);
        }
      } else if (isContainerNode(child)) {
        stack.push(child.id);
      }
    }
  }
}

/**
 * Returns every SketchNode ID inside the active component OR inside the built-in 2D folder
 * (including any DrawLayerNode / SvgDocumentNode containers) in deterministic order.
 */
export function collectComponentAnd2DSketchIds(doc: ProjectDocument): readonly NodeId[] {
  const seen = new Set<NodeId>();
  const out: NodeId[] = [];
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind === 'component') {
    for (const id of comp.childIds) {
      const node = doc.nodes[id];
      if (node?.kind === 'sketch' && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      } else if (node?.kind === 'folder' && node.role !== 'images') {
        collectNestedSketchIds(doc, node.id, seen, out);
      }
    }
  }
  const folder2d = find2DFolder(doc);
  if (folder2d) {
    collectNestedSketchIds(doc, folder2d.id, seen, out);
  }
  return out;
}
