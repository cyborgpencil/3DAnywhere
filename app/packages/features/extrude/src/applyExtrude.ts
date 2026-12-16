import {
  addFeatureCommand,
  addNodeCommand,
  collectComponentAnd2DSketchIds,
  setNodeVisibilityCommand,
  type BodyNode,
  type CutFeature,
  type DocumentStore,
  type ExtrudeDirection,
  type ExtrudeFeature,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type SketchNode,
} from '@3da/core';

export type ExtrudePickFilter = 'profiles' | 'curves' | 'faces' | 'bodies';

export type ExtrudeOperationUi = 'add' | 'cut' | 'new' | 'intersect';

export const ALL_VISIBLE_SKETCHES_ID = '__all_visible__';

export type ExtrudeDraft = {
  readonly distanceMm: number;
  readonly direction: ExtrudeDirection;
  readonly operation: ExtrudeOperationUi;
  readonly sketchId: NodeId;
  readonly targetBodyIds: readonly NodeId[];
  /** Extrude all visible sketches into separate features in one atomic undo batch (`spb-04`). */
  readonly allVisibleSketches?: boolean | undefined;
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

function nextFeatureName(doc: ProjectDocument, kind: 'extrude' | 'cut', offset = 0): string {
  const component = doc.nodes[doc.activeComponentId];
  const prefix = kind === 'cut' ? 'Cut' : 'Extrude';
  const count =
    (component?.kind === 'component'
      ? component.features.filter((feature) => feature.kind === kind).length + 1
      : 1) + offset;
  return `${prefix} ${String(count)}`;
}

function findFirstSketchMatching(
  doc: ProjectDocument,
  sketchIds: readonly NodeId[],
  predicate: (node: SketchNode) => boolean,
): NodeId | null {
  for (let i = sketchIds.length - 1; i >= 0; i -= 1) {
    const childId = sketchIds[i];
    const node = childId !== undefined ? doc.nodes[childId] : undefined;
    if (node?.kind === 'sketch' && predicate(node)) {
      return childId ?? null;
    }
  }
  return null;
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
  const sketchIds = collectComponentAnd2DSketchIds(doc);
  return (
    findFirstSketchMatching(
      doc,
      sketchIds,
      (node) => node.visible && Object.values(node.entities).some((entity) => !entity.reference),
    ) ??
    findFirstSketchMatching(doc, sketchIds, (node) => node.visible) ??
    findFirstSketchMatching(doc, sketchIds, () => true)
  );
}

function resolveExtrudeFeature(args: {
  readonly doc: ProjectDocument;
  readonly draft: ExtrudeDraft;
  readonly sketchId: NodeId;
  readonly featureId: NodeId;
  readonly name: string;
}): ExtrudeFeature | CutFeature {
  const { doc, draft, sketchId, featureId, name } = args;
  const pickedIds =
    !draft.allVisibleSketches &&
    draft.regionMode === 'pick' &&
    draft.profileIds &&
    draft.profileIds.length > 0
      ? [...draft.profileIds]
      : undefined;
  const curveIds =
    !draft.allVisibleSketches && draft.curveIds && draft.curveIds.length > 0
      ? [...draft.curveIds]
      : undefined;
  const base = {
    id: featureId,
    name,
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
  const hasExistingBody =
    draft.targetBodyIds.length > 0 ||
    Object.values(doc.nodes).some(
      (node) => node.kind === 'body' && node.parentId === doc.activeComponentId,
    );
  if (draft.operation === 'cut') {
    return { ...base, kind: 'cut', targetBodyIds: draft.targetBodyIds };
  }
  if (draft.operation === 'intersect') {
    return { ...base, kind: 'extrude', operation: 'intersect', targetBodyIds: draft.targetBodyIds };
  }
  if (draft.operation === 'add' && hasExistingBody) {
    return { ...base, kind: 'extrude', operation: 'join', targetBodyIds: draft.targetBodyIds };
  }
  return { ...base, kind: 'extrude', operation: 'new-body' };
}

function buildExtrudeEntry(args: {
  readonly doc: ProjectDocument;
  readonly draft: ExtrudeDraft;
  readonly sketchId: NodeId;
  readonly nameOffset: number;
  readonly nextId: IdGenerator;
}) {
  const { doc, draft, sketchId, nameOffset, nextId } = args;
  const featureId = nextId();
  const bodyId = nextId();
  const name = nextFeatureName(doc, draft.operation === 'cut' ? 'cut' : 'extrude', nameOffset);
  const feature = resolveExtrudeFeature({ doc, draft, sketchId, featureId, name });
  const createsNewBody = feature.kind === 'cut' || feature.operation === 'new-body';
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
    ...(createsNewBody ? [addNodeCommand(body)] : []),
    ...(doc.nodes[sketchId]?.visible ? [setNodeVisibilityCommand(sketchId, false)] : []),
  ];
  return {
    featureId,
    bodyId: createsNewBody ? bodyId : featureId,
    name: feature.name,
    commands,
  };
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
  const entry = buildExtrudeEntry({ doc, draft, sketchId, nameOffset: 0, nextId });
  const ok = store.dispatchBatch(`Add ${entry.name}`, entry.commands);
  if (!ok) {
    return null;
  }
  return { featureId: entry.featureId, bodyId: entry.bodyId };
}

/**
 * Adds one separate Extrude/Cut feature (and hides each consumed sketch) for every visible
 * sketch in one atomic undo batch (`spb-04`, `Q-SP5`).
 */
export function applyAllVisibleExtrudeDrafts(
  store: DocumentStore,
  draft: ExtrudeDraft,
  sketchIds: readonly NodeId[],
  nextId: IdGenerator,
): { readonly featureIds: readonly NodeId[]; readonly bodyIds: readonly NodeId[] } | null {
  const doc = store.getDocument();
  const validIds = sketchIds.filter((id) => doc.nodes[id]?.kind === 'sketch');
  if (validIds.length === 0) return null;
  const entries = validIds.map((sketchId, idx) =>
    buildExtrudeEntry({ doc, draft, sketchId, nameOffset: idx, nextId }),
  );
  const firstEntry = entries[0];
  const label =
    entries.length === 1 && firstEntry
      ? `Add ${firstEntry.name}`
      : `Extrude ${String(entries.length)} sketches`;
  const ok = store.dispatchBatch(
    label,
    entries.flatMap((entry) => entry.commands),
  );
  if (!ok) return null;
  return {
    featureIds: entries.map((e) => e.featureId),
    bodyIds: entries.map((e) => e.bodyId),
  };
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

export type PickOpenTargetSketchDeps = {
  readonly sketchId: NodeId | null;
  readonly visibleExtrudableSketchIds: readonly NodeId[];
  readonly sketchHasProfile: (id: NodeId | null) => boolean;
};

/** Picks the target sketch when opening Extrude, preferring sketches that actually contain an extrudable profile. */
export function pickOpenTargetSketch(
  deps: PickOpenTargetSketchDeps,
  feature?: { readonly sketchId?: NodeId | undefined },
  options?: { readonly sketchId?: NodeId | undefined },
  selectedPartSketchId?: NodeId | null,
): NodeId | null {
  if (feature?.sketchId) return feature.sketchId;
  if (options?.sketchId) return options.sketchId;
  const newestVisible =
    deps.visibleExtrudableSketchIds[deps.visibleExtrudableSketchIds.length - 1] ?? null;
  const candidates = [selectedPartSketchId ?? null, deps.sketchId, newestVisible];
  for (const id of candidates) {
    if (id !== null && deps.sketchHasProfile(id)) {
      return id;
    }
  }
  return selectedPartSketchId ?? deps.sketchId ?? deps.visibleExtrudableSketchIds[0] ?? null;
}
