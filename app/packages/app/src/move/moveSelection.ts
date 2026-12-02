import type { NodeId, ProjectDocument } from '@3da/core';
import { EMPTY_MOVE_SELECTION, type MoveSelection } from '../../../features/move/src/index';

/** Everything the Move tool can be fed from: the canvas, Features / Outliner and sketch picks. */
export type MoveSelectionSources = {
  readonly doc: ProjectDocument;
  readonly solids: readonly { readonly handleId: string; readonly featureId: NodeId | null }[];
  readonly selectedSolids: readonly { readonly handleId: string }[];
  readonly outlinerNodeId: NodeId | null;
  readonly timelineFeatureId: NodeId | null;
  /** Entities picked inside the open sketch (empty means the whole sketch). */
  readonly entityIds: readonly NodeId[];
};

function solidFeatureIds(sources: MoveSelectionSources): NodeId[] {
  const ids = new Set<NodeId>();
  const known = new Set(
    sources.solids.map((s) => s.featureId).filter((id): id is NodeId => id !== null),
  );
  for (const ref of sources.selectedSolids) {
    const solid = sources.solids.find((s) => s.handleId === ref.handleId);
    if (solid?.featureId) ids.add(solid.featureId);
  }
  const node =
    sources.outlinerNodeId === null ? undefined : sources.doc.nodes[sources.outlinerNodeId];
  if (node?.kind === 'body' && node.sourceFeatureId !== null && known.has(node.sourceFeatureId)) {
    ids.add(node.sourceFeatureId);
  }
  if (sources.timelineFeatureId !== null && known.has(sources.timelineFeatureId)) {
    ids.add(sources.timelineFeatureId);
  }
  return [...ids];
}

/**
 * One selection for the one Move tool. Inside an open sketch it is the picked entities, or the
 * whole sketch when none are picked. Otherwise it gathers selected solids (canvas, box, multi),
 * the Outliner row (body, sketch or plane) and the Features row.
 */
export function readMoveSelection(sources: MoveSelectionSources): MoveSelection {
  const { doc } = sources;
  if (doc.activeSketchId !== null) {
    const sketch = doc.nodes[doc.activeSketchId];
    const entityIds =
      sketch?.kind === 'sketch'
        ? sources.entityIds.filter((id) => sketch.entities[id] !== undefined)
        : [];
    return entityIds.length > 0
      ? { ...EMPTY_MOVE_SELECTION, entities: { sketchId: doc.activeSketchId, entityIds } }
      : { ...EMPTY_MOVE_SELECTION, sketches: [doc.activeSketchId] };
  }
  const node = sources.outlinerNodeId === null ? undefined : doc.nodes[sources.outlinerNodeId];
  return {
    solids: solidFeatureIds(sources),
    sketches: node?.kind === 'sketch' ? [node.id] : [],
    planes: node?.kind === 'plane' ? [node.id] : [],
    entities: null,
  };
}
