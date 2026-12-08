import {
  addFeatureCommand,
  addNodeCommand,
  removeNodeCommand,
  setNodeVisibilityCommand,
  type BasePlaneName,
  type BodyNode,
  type Command,
  type DocumentStore,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type SplitFeature,
  type SplitKeep,
  updateSplitFeatureCommand,
} from '@3da/core';
import type { SplitDraft } from './manifest';

export type { SplitDraft };

export function defaultSplitDraft(
  bodyId: NodeId,
  plane: BasePlaneName = 'YZ',
  offsetMm = 0,
  keep: SplitKeep = 'both',
): SplitDraft {
  return {
    bodyId,
    toolKind: 'plane',
    plane,
    face: null,
    faceLabel: null,
    sketchId: null,
    toolBodyId: null,
    offsetMm,
    keep,
  };
}

export function nextSplitFeatureName(doc: ProjectDocument): string {
  const component = doc.nodes[doc.activeComponentId];
  const count =
    component?.kind === 'component'
      ? component.features.filter((feature) => feature.kind === 'split').length + 1
      : 1;
  return `Split ${String(count)}`;
}

export function splitResultBodyIds(featureId: NodeId, keep: SplitKeep): readonly NodeId[] {
  if (keep === 'a') return [`${featureId}.A`];
  if (keep === 'b') return [`${featureId}.B`];
  return [`${featureId}.A`, `${featureId}.B`];
}

export function buildSplitToolFromDraft(draft: SplitDraft): SplitFeature['tool'] | null {
  if (draft.toolKind === 'face') {
    if (!draft.face || !Number.isFinite(draft.offsetMm)) return null;
    return { kind: 'face', face: draft.face, offsetMm: draft.offsetMm };
  }
  if (draft.toolKind === 'sketch') {
    if (!draft.sketchId) return null;
    return { kind: 'sketch', sketchId: draft.sketchId };
  }
  if (draft.toolKind === 'body') {
    if (!draft.toolBodyId || draft.toolBodyId === draft.bodyId) return null;
    return { kind: 'body', toolBodyId: draft.toolBodyId };
  }
  if (!Number.isFinite(draft.offsetMm)) return null;
  return { kind: 'plane', plane: draft.plane, offsetMm: draft.offsetMm };
}

export function buildSplitFeature(id: NodeId, name: string, draft: SplitDraft): SplitFeature {
  const tool = buildSplitToolFromDraft(draft) ?? {
    kind: 'plane',
    plane: draft.plane,
    offsetMm: Number.isFinite(draft.offsetMm) ? draft.offsetMm : 0,
  };
  return {
    id,
    name,
    suppressed: false,
    kind: 'split',
    bodyId: draft.bodyId,
    tool,
    keep: draft.keep,
  };
}

function findBodyBySourceFeature(doc: ProjectDocument, sourceId: NodeId): BodyNode | null {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId === sourceId) {
      return node;
    }
  }
  return null;
}

/**
 * Adds a Split feature and replaces the source BodyNode with 1 or 2 output BodyNodes
 * (`<splitId>.A` and/or `<splitId>.B`) in a single undoable transaction.
 */
export function applySplitDraft(
  store: DocumentStore,
  draft: SplitDraft,
  nextId: IdGenerator,
): {
  readonly featureId: NodeId;
  readonly bodyNodeIds: readonly NodeId[];
  readonly resultIds: readonly NodeId[];
} | null {
  if (!draft.bodyId || buildSplitToolFromDraft(draft) === null) {
    return null;
  }
  const doc = store.getDocument();
  const component = doc.nodes[doc.activeComponentId];
  if (component?.kind !== 'component') {
    return null;
  }
  const featureId = nextId();
  const name = nextSplitFeatureName(doc);
  const feature = buildSplitFeature(featureId, name, draft);
  const oldBody = findBodyBySourceFeature(doc, draft.bodyId);
  const baseName = oldBody?.name ?? 'Body 1';
  const parentId = oldBody?.parentId ?? doc.activeComponentId;
  const visible = oldBody?.visible ?? true;
  const resultIds = splitResultBodyIds(featureId, draft.keep);
  const commands: Command[] = [addFeatureCommand(doc.activeComponentId, feature)];
  if (feature.tool.kind === 'sketch' && doc.nodes[feature.tool.sketchId]?.visible) {
    commands.push(setNodeVisibilityCommand(feature.tool.sketchId, false));
  }
  if (oldBody) {
    commands.push(removeNodeCommand(oldBody.id));
  }
  const bodyNodeIds: NodeId[] = [];
  resultIds.forEach((sourceFeatureId, idx) => {
    const bodyId = nextId();
    bodyNodeIds.push(bodyId);
    const bodyName = idx === 1 && draft.keep === 'both' ? `${baseName} (2)` : baseName;
    const body: BodyNode = {
      id: bodyId,
      kind: 'body',
      name: bodyName,
      parentId,
      visible,
      locked: false,
      sourceFeatureId,
    };
    commands.push(addNodeCommand(body));
  });
  const ok = store.dispatchBatch(`Add ${name}`, commands);
  return ok ? { featureId, bodyNodeIds, resultIds } : null;
}

/** Updates the splitting tool and offset of an existing Split in one undoable step; body and Keep stay fixed. */
export function applySplitEdit(
  store: DocumentStore,
  featureId: NodeId,
  draft: SplitDraft,
): boolean {
  const tool = buildSplitToolFromDraft(draft);
  if (!tool) return false;
  const doc = store.getDocument();
  return store.dispatch(updateSplitFeatureCommand(doc.activeComponentId, featureId, { tool }));
}
