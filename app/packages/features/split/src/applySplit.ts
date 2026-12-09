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
    tiltUDeg: 0,
    tiltVDeg: 0,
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

function optionalTiltFields(
  tiltUDeg: number,
  tiltVDeg: number,
): { readonly tiltUDeg?: number; readonly tiltVDeg?: number } {
  return {
    ...(Math.abs(tiltUDeg) >= 1e-6 ? { tiltUDeg } : {}),
    ...(Math.abs(tiltVDeg) >= 1e-6 ? { tiltVDeg } : {}),
  };
}

export function buildSplitToolFromDraft(draft: SplitDraft): SplitFeature['tool'] | null {
  if (draft.toolKind === 'face') {
    if (
      !draft.face ||
      !Number.isFinite(draft.offsetMm) ||
      !Number.isFinite(draft.tiltUDeg) ||
      !Number.isFinite(draft.tiltVDeg)
    ) {
      return null;
    }
    return {
      kind: 'face',
      face: draft.face,
      offsetMm: draft.offsetMm,
      ...optionalTiltFields(draft.tiltUDeg, draft.tiltVDeg),
    };
  }
  if (draft.toolKind === 'sketch') {
    if (!draft.sketchId) return null;
    return { kind: 'sketch', sketchId: draft.sketchId };
  }
  if (draft.toolKind === 'body') {
    if (!draft.toolBodyId || draft.toolBodyId === draft.bodyId) return null;
    return { kind: 'body', toolBodyId: draft.toolBodyId };
  }
  if (
    !Number.isFinite(draft.offsetMm) ||
    !Number.isFinite(draft.tiltUDeg) ||
    !Number.isFinite(draft.tiltVDeg)
  ) {
    return null;
  }
  return {
    kind: 'plane',
    plane: draft.plane,
    offsetMm: draft.offsetMm,
    ...optionalTiltFields(draft.tiltUDeg, draft.tiltVDeg),
  };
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

function featureDisplayName(doc: ProjectDocument, featureId: NodeId): string | null {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'component') continue;
    const found = node.features.find((f) => f.id === featureId);
    if (found) return found.name;
  }
  return null;
}

function createFallbackIdGen(doc: ProjectDocument, prefix: string): IdGenerator {
  let seq = 0;
  return () => {
    let candidate = `${prefix}-${String(++seq)}`;
    while (doc.nodes[candidate] !== undefined) {
      candidate = `${prefix}-${String(++seq)}`;
    }
    return candidate;
  };
}

function syncSplitKeepBodies(args: {
  readonly doc: ProjectDocument;
  readonly featureId: NodeId;
  readonly keep: SplitKeep;
  readonly existingA: BodyNode | null;
  readonly existingB: BodyNode | null;
  readonly storedBodyId: NodeId;
  readonly allocId: IdGenerator;
}): Command[] {
  const { doc, featureId, keep, existingA, existingB, storedBodyId, allocId } = args;
  const commands: Command[] = [];
  const rawName = existingA?.name ?? existingB?.name.replace(/ \(2\)$/, '');
  const baseName = rawName ?? featureDisplayName(doc, storedBodyId) ?? 'Body 1';
  const parentId = existingA?.parentId ?? existingB?.parentId ?? doc.activeComponentId;
  const visible = existingA?.visible ?? existingB?.visible ?? true;
  if (existingA) commands.push(removeNodeCommand(existingA.id));
  if (existingB) commands.push(removeNodeCommand(existingB.id));
  splitResultBodyIds(featureId, keep).forEach((sourceFeatureId, idx) => {
    const bodyName = idx === 1 && keep === 'both' ? `${baseName} (2)` : baseName;
    commands.push(
      addNodeCommand({
        id: allocId(),
        kind: 'body',
        name: bodyName,
        parentId,
        visible,
        locked: false,
        sourceFeatureId,
      }),
    );
  });
  return commands;
}

function rebindSplitBodyNodes(args: {
  readonly doc: ProjectDocument;
  readonly featureId: NodeId;
  readonly prevBodyId: NodeId;
  readonly nextBodyId: NodeId;
  readonly keep: SplitKeep;
  readonly existingA: BodyNode | null;
  readonly existingB: BodyNode | null;
  readonly allocId: IdGenerator;
}): Command[] {
  const { doc, featureId, prevBodyId, nextBodyId, keep, existingA, existingB, allocId } = args;
  const commands: Command[] = [];
  if (findBodyBySourceFeature(doc, prevBodyId) === null) {
    const oldRaw = existingA?.name ?? existingB?.name.replace(/ \(2\)$/, '');
    const oldName = oldRaw ?? featureDisplayName(doc, prevBodyId) ?? 'Body 1';
    commands.push(
      addNodeCommand({
        id: allocId(),
        kind: 'body',
        name: oldName,
        parentId: existingA?.parentId ?? existingB?.parentId ?? doc.activeComponentId,
        visible: existingA?.visible ?? existingB?.visible ?? true,
        locked: false,
        sourceFeatureId: prevBodyId,
      }),
    );
  }
  const newTarget = findBodyBySourceFeature(doc, nextBodyId);
  const newBaseName = newTarget?.name ?? featureDisplayName(doc, nextBodyId) ?? 'Body 1';
  const newParentId = newTarget?.parentId ?? doc.activeComponentId;
  const newVisible = newTarget?.visible ?? true;
  if (newTarget) commands.push(removeNodeCommand(newTarget.id));
  if (existingA) commands.push(removeNodeCommand(existingA.id));
  if (existingB) commands.push(removeNodeCommand(existingB.id));
  splitResultBodyIds(featureId, keep).forEach((sourceFeatureId, idx) => {
    const bodyName = idx === 1 && keep === 'both' ? `${newBaseName} (2)` : newBaseName;
    commands.push(
      addNodeCommand({
        id: allocId(),
        kind: 'body',
        name: bodyName,
        parentId: newParentId,
        visible: newVisible,
        locked: false,
        sourceFeatureId,
      }),
    );
  });
  return commands;
}

/** Updates target body, splitting tool, offset, and Keep of an existing Split in one undoable step. */
export function applySplitEdit(
  store: DocumentStore,
  featureId: NodeId,
  draft: SplitDraft,
  nextId?: IdGenerator,
): boolean {
  const tool = buildSplitToolFromDraft(draft);
  if (!draft.bodyId || !tool) return false;
  const doc = store.getDocument();
  const comp = doc.nodes[doc.activeComponentId];
  const stored =
    comp?.kind === 'component'
      ? comp.features.find((f): f is SplitFeature => f.id === featureId && f.kind === 'split')
      : undefined;
  if (!stored) return false;
  const allocId = nextId ?? createFallbackIdGen(doc, `split-body-${featureId}`);
  const commands: Command[] = [
    updateSplitFeatureCommand(doc.activeComponentId, featureId, {
      bodyId: draft.bodyId,
      tool,
      keep: draft.keep,
    }),
  ];
  if (tool.kind === 'sketch' && doc.nodes[tool.sketchId]?.visible) {
    commands.push(setNodeVisibilityCommand(tool.sketchId, false));
  }
  const existingA = findBodyBySourceFeature(doc, `${featureId}.A`);
  const existingB = findBodyBySourceFeature(doc, `${featureId}.B`);
  if (draft.bodyId !== stored.bodyId) {
    commands.push(
      ...rebindSplitBodyNodes({
        doc,
        featureId,
        prevBodyId: stored.bodyId,
        nextBodyId: draft.bodyId,
        keep: draft.keep,
        existingA,
        existingB,
        allocId,
      }),
    );
  } else if (draft.keep !== stored.keep) {
    commands.push(
      ...syncSplitKeepBodies({
        doc,
        featureId,
        keep: draft.keep,
        existingA,
        existingB,
        storedBodyId: stored.bodyId,
        allocId,
      }),
    );
  }
  return store.dispatchBatch(`Update ${stored.name}`, commands);
}
