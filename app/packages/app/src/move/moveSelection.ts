import { getSketchNode, type NodeId, type ProjectDocument, type SketchNode } from '@3da/core';
import { EMPTY_MOVE_SELECTION, type MoveSelection } from '../../../features/move/src/index';
import { getImportedBodies } from '../files/importRegistry';
import { canonicalSolidTargetId } from '../model/importedBodyTransforms';

/** Everything the Move tool can be fed from: the canvas, Features / Outliner and sketch picks. */
export type MoveSelectionSources = {
  readonly doc: ProjectDocument;
  readonly solids: readonly {
    readonly handleId: string;
    readonly featureId: NodeId | null;
    readonly bodyId?: NodeId | undefined;
  }[];
  readonly selectedSolids: readonly { readonly handleId: string }[];
  readonly outlinerNodeId: NodeId | null;
  readonly timelineFeatureId: NodeId | null;
  /** Entities picked inside the open sketch (empty means the whole sketch). */
  readonly entityIds: readonly NodeId[];
};

function solidFeatureIds(sources: MoveSelectionSources): NodeId[] {
  const imported = getImportedBodies();
  const ids = new Set<NodeId>();
  const known = new Set(sources.solids.map((s) => canonicalSolidTargetId(s, imported)));
  for (const ref of sources.selectedSolids) {
    const solid = sources.solids.find((s) => s.handleId === ref.handleId);
    if (solid) ids.add(canonicalSolidTargetId(solid, imported));
  }
  const node =
    sources.outlinerNodeId === null ? undefined : sources.doc.nodes[sources.outlinerNodeId];
  if (node?.kind === 'body') {
    const key = node.sourceFeatureId ?? node.id;
    if (known.has(key)) ids.add(key);
  }
  if (sources.timelineFeatureId !== null && known.has(sources.timelineFeatureId)) {
    ids.add(sources.timelineFeatureId);
  }
  return [...ids];
}

function isMovableCurve(sketch: SketchNode, id: NodeId): boolean {
  const entity = sketch.entities[id];
  if (entity === undefined || entity.reference === true) return false;
  return entity.kind === 'circle' || entity.kind === 'arc';
}

/**
 * Entities Move should start with. A selected circle or arc is seeded so the existing gizmo
 * translates it (the center, or the arc's three points). Otherwise the selected point is used,
 * matching the previous point-drag path.
 */
export function seedSketchMoveEntityIds(input: {
  readonly doc: ProjectDocument;
  readonly selectedEntityIds: readonly NodeId[];
  readonly selectedPointId: NodeId | null;
}): readonly NodeId[] {
  if (input.doc.activeSketchId === null) return [];
  const sketch = getSketchNode(input.doc, input.doc.activeSketchId);
  if (!sketch) return [];
  const curves = input.selectedEntityIds.filter((id) => isMovableCurve(sketch, id));
  if (curves.length > 0) return curves;
  const pointId = input.selectedPointId;
  return pointId !== null && sketch.entities[pointId]?.kind === 'point' ? [pointId] : [];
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
