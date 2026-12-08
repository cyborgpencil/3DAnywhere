import {
  addFeatureCommand,
  addNodeCommand,
  setNodeVisibilityCommand,
  type BodyNode,
  type DocumentStore,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type RevolveAngleMode,
  type RevolveAxis,
  type RevolveFeature,
  type RevolveOperation,
} from '@3da/core';
import { findSketchForRevolve, pickDefaultAxis } from './revolveMath';

export type RevolveDraft = {
  readonly sketchId: NodeId | null;
  readonly profileId: NodeId | null;
  /** Picked closed profiles (region ids); undefined = every closed profile of the sketch. */
  readonly profileIds?: readonly NodeId[] | undefined;
  /** True once a ghost sketch's profile or axis line was picked on the canvas (frame `mt-15`). */
  readonly ghostPick?: boolean | undefined;
  readonly axis: RevolveAxis | null;
  readonly angleMode: RevolveAngleMode;
  readonly angleDeg: number;
  readonly angle2Deg: number;
  readonly flip: boolean;
  readonly operation: RevolveOperation;
  readonly targetBodyIds: readonly NodeId[];
};

export function nextRevolveName(doc: ProjectDocument): string {
  const component = doc.nodes[doc.activeComponentId];
  const count =
    component?.kind === 'component'
      ? component.features.filter((f) => f.kind === 'revolve').length + 1
      : 1;
  return `Revolve ${String(count)}`;
}

export function defaultRevolveDraft(
  doc: ProjectDocument,
  sketchId: NodeId,
  targetBodyIds: readonly NodeId[] = [],
): RevolveDraft {
  const sketch = doc.nodes[sketchId];
  const plane = sketch?.kind === 'sketch' ? doc.nodes[sketch.planeId] : undefined;
  const hasExistingBody = Object.values(doc.nodes).some(
    (n) => n.kind === 'body' && n.parentId === doc.activeComponentId,
  );
  const faceFeatureId =
    plane?.kind === 'plane' && plane.source.kind === 'face' && hasExistingBody
      ? plane.source.featureId
      : null;
  const resolvedTargets =
    targetBodyIds.length > 0 ? targetBodyIds : faceFeatureId !== null ? [faceFeatureId] : [];
  return {
    sketchId,
    profileId: null,
    axis: pickDefaultAxis(doc, sketchId),
    angleMode: 'full',
    angleDeg: 360,
    angle2Deg: 0,
    flip: false,
    operation: faceFeatureId !== null ? 'join' : 'new-body',
    targetBodyIds: resolvedTargets,
  };
}

export function draftFromRevolveFeature(
  feature: RevolveFeature,
  fallbackTargetIds: readonly NodeId[],
): RevolveDraft {
  return {
    sketchId: feature.sketchId,
    profileId: feature.profileId,
    ...(feature.profileIds ? { profileIds: [...feature.profileIds], ghostPick: true } : {}),
    axis: feature.axis,
    angleMode: feature.angleMode,
    angleDeg: feature.angleDeg,
    angle2Deg: feature.angle2Deg ?? 0,
    flip: feature.flip,
    operation: feature.operation,
    targetBodyIds:
      feature.targetBodyIds && feature.targetBodyIds.length > 0
        ? feature.targetBodyIds
        : fallbackTargetIds,
  };
}

export function buildRevolvePreviewFeature(
  draft: RevolveDraft,
  id = 'preview-revolve',
): RevolveFeature | null {
  if (draft.sketchId === null || draft.axis === null) return null;
  return {
    id,
    name: 'Preview',
    suppressed: false,
    kind: 'revolve',
    sketchId: draft.sketchId,
    profileId: draft.profileId,
    ...(draft.profileIds ? { profileIds: [...draft.profileIds] } : {}),
    axis: draft.axis,
    angleMode: draft.angleMode,
    angleDeg: draft.angleMode === 'full' ? 360 : draft.angleDeg,
    ...(draft.angleMode === 'two-sides' ? { angle2Deg: draft.angle2Deg } : {}),
    flip: draft.flip,
    operation: draft.operation,
    ...(draft.operation !== 'new-body' ? { targetBodyIds: draft.targetBodyIds } : {}),
  };
}

/** Adds a Revolve feature (and Body node for New body) in one undo batch. */
export function applyRevolveDraft(
  store: DocumentStore,
  draft: RevolveDraft,
  nextId: IdGenerator,
): { readonly featureId: NodeId; readonly bodyId: NodeId | null } | null {
  const doc = store.getDocument();
  const sketchId = findSketchForRevolve(doc, draft.sketchId);
  if (sketchId === null || draft.axis === null) {
    return null;
  }
  const featureId = nextId();
  const name = nextRevolveName(doc);
  const feature: RevolveFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'revolve',
    sketchId,
    profileId: draft.profileId,
    ...(draft.profileIds ? { profileIds: [...draft.profileIds] } : {}),
    axis: draft.axis,
    angleMode: draft.angleMode,
    angleDeg: draft.angleMode === 'full' ? 360 : draft.angleDeg,
    ...(draft.angleMode === 'two-sides' ? { angle2Deg: draft.angle2Deg } : {}),
    flip: draft.flip,
    operation: draft.operation,
    ...(draft.operation !== 'new-body' ? { targetBodyIds: draft.targetBodyIds } : {}),
  };
  const hideSketch = doc.nodes[sketchId]?.visible
    ? [setNodeVisibilityCommand(sketchId, false)]
    : [];
  if (draft.operation !== 'new-body') {
    const ok = store.dispatchBatch(`Add ${name}`, [
      addFeatureCommand(doc.activeComponentId, feature),
      ...hideSketch,
    ]);
    return ok ? { featureId, bodyId: null } : null;
  }
  const bodyId = nextId();
  const body: BodyNode = {
    id: bodyId,
    kind: 'body',
    name,
    parentId: doc.activeComponentId,
    visible: true,
    locked: false,
    sourceFeatureId: featureId,
  };
  const ok = store.dispatchBatch(`Add ${name}`, [
    addFeatureCommand(doc.activeComponentId, feature),
    addNodeCommand(body),
    ...hideSketch,
  ]);
  return ok ? { featureId, bodyId } : null;
}
