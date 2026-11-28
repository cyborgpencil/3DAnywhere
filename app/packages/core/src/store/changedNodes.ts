import type { Patch } from '../commands/immer';
import type { NodeId } from '../document/ids';
import type { ProjectDocument } from '../document/types';

function addAllNodeIds(target: Set<NodeId>, doc: ProjectDocument): void {
  for (const id of Object.keys(doc.nodes)) {
    target.add(id);
  }
}

/** Extracts affected document node ids from Immer patches. */
export function extractChangedNodeIds(
  patches: readonly Patch[],
  prevDoc: ProjectDocument,
  nextDoc: ProjectDocument,
): ReadonlySet<NodeId> {
  const changed = new Set<NodeId>();
  for (const patch of patches) {
    const rootSegment = patch.path[0];
    if (rootSegment === undefined) {
      addAllNodeIds(changed, prevDoc);
      addAllNodeIds(changed, nextDoc);
      continue;
    }
    if (rootSegment === 'nodes') {
      const nodeSegment = patch.path[1];
      if (typeof nodeSegment === 'string') {
        changed.add(nodeSegment);
      } else {
        addAllNodeIds(changed, prevDoc);
        addAllNodeIds(changed, nextDoc);
      }
    }
  }
  return changed;
}
