import {
  addFeatureCommand,
  addNodeCommand,
  setNodeVisibilityCommand,
  type BodyNode,
  type CutFeature,
  type DocumentStore,
  type ExtrudeDirection,
  type ExtrudeFeature,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';

export type ExtrudePickFilter = 'profiles' | 'curves' | 'faces' | 'bodies';

export type ExtrudeDraft = {
  readonly distanceMm: number;
  readonly direction: ExtrudeDirection;
  readonly operation: 'add' | 'cut' | 'new';
  readonly sketchId: NodeId;
  readonly targetBodyIds: readonly NodeId[];
  /** Open sketches: wall thickness in mm (0 = surface). */
  readonly thicknessMm?: number | undefined;
  /** Optional subset of outer region profile ids to extrude (when `regionMode === 'pick'`). */
  readonly profileIds?: readonly NodeId[] | undefined;
  /** Optional subset of open-chain curve ids to extrude as thin walls or surfaces. */
  readonly curveIds?: readonly NodeId[] | undefined;
  readonly regionMode?: 'all' | 'pick' | undefined;
  /** Active canvas selection filter in Extrude (Profiles, Curves, Faces, Bodies). */
  readonly pickFilter?: ExtrudePickFilter | undefined;
  readonly svgFileName?: string | undefined;
  /** The profile came from a ghosted (eye-on) sketch picked in Part mode (frame `mt-06`). */
  readonly ghostPick?: boolean | undefined;
};

function nextFeatureName(doc: ProjectDocument, kind: 'extrude' | 'cut'): string {
  const component = doc.nodes[doc.activeComponentId];
  const prefix = kind === 'cut' ? 'Cut' : 'Extrude';
  const count =
    component?.kind === 'component'
      ? component.features.filter((feature) => feature.kind === kind).length + 1
      : 1;
  return `${prefix} ${String(count)}`;
}

export function findSketchForExtrude(
  doc: ProjectDocument,
  preferredSketchId?: NodeId | null,
): NodeId | null {
  if (preferredSketchId && doc.nodes[preferredSketchId]?.kind === 'sketch') {
    return preferredSketchId;
  }
  if (doc.activeSketchId !== null) {
    return doc.activeSketchId;
  }
  const component = doc.nodes[doc.activeComponentId];
  if (component?.kind !== 'component') {
    return null;
  }
  for (let i = component.childIds.length - 1; i >= 0; i -= 1) {
    const childId = component.childIds[i];
    if (childId !== undefined && doc.nodes[childId]?.kind === 'sketch') {
      return childId;
    }
  }
  return null;
}

/** Adds an Extrude or Cut feature and a Body node in one undo batch. */
export function applyExtrudeDraft(
  store: DocumentStore,
  draft: ExtrudeDraft,
  nextId: IdGenerator,
): { readonly featureId: NodeId; readonly bodyId: NodeId } | null {
  const doc = store.getDocument();
  const sketchId = findSketchForExtrude(doc, draft.sketchId);
  if (sketchId === null) {
    return null;
  }
  const featureId = nextId();
  const bodyId = nextId();
  const pickedIds =
    draft.regionMode === 'pick' && draft.profileIds && draft.profileIds.length > 0
      ? [...draft.profileIds]
      : undefined;
  const curveIds = draft.curveIds && draft.curveIds.length > 0 ? [...draft.curveIds] : undefined;
  const base = {
    id: featureId,
    name: nextFeatureName(doc, draft.operation === 'cut' ? 'cut' : 'extrude'),
    suppressed: false,
    sketchId,
    profileId: null,
    ...(pickedIds ? { profileIds: pickedIds } : {}),
    ...(curveIds ? { curveIds } : {}),
    distanceMm: draft.distanceMm,
    direction: draft.direction,
    ...(draft.thicknessMm !== undefined && draft.thicknessMm > 0
      ? { thicknessMm: draft.thicknessMm }
      : {}),
  };
  const feature: ExtrudeFeature | CutFeature =
    draft.operation === 'cut'
      ? { ...base, kind: 'cut', targetBodyIds: draft.targetBodyIds }
      : { ...base, kind: 'extrude' };
  const body: BodyNode = {
    id: bodyId,
    kind: 'body',
    name: feature.name,
    parentId: doc.activeComponentId,
    visible: true,
    locked: false,
    sourceFeatureId: featureId,
  };
  const commands = [
    addFeatureCommand(doc.activeComponentId, feature),
    addNodeCommand(body),
    ...(doc.nodes[sketchId]?.visible ? [setNodeVisibilityCommand(sketchId, false)] : []),
  ];
  const ok = store.dispatchBatch(`Add ${feature.name}`, commands);
  if (!ok) {
    return null;
  }
  return { featureId, bodyId };
}

export function defaultExtrudeDraft(
  sketchId: NodeId,
  targetBodyIds: readonly NodeId[] = [],
  hasExistingBody = false,
): ExtrudeDraft {
  return {
    distanceMm: 10,
    direction: 'positive',
    operation: hasExistingBody ? 'add' : 'new',
    sketchId,
    targetBodyIds,
  };
}
