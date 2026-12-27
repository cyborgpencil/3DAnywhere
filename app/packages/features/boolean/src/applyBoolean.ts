import {
  addFeatureCommand,
  updateBooleanFeatureCommand,
  type BooleanFeature,
  type BooleanOperation,
  type DocumentStore,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';

export type BooleanPickSlot = 'target' | 'tool';

export type BooleanBodyOption = {
  readonly featureId: NodeId;
  readonly name: string;
  readonly volumeMm3: number;
  readonly bodyKind?: 'brep' | 'mesh' | 'scan' | undefined;
  readonly bodyId?: NodeId | null | undefined;
  readonly scanId?: NodeId | null | undefined;
};

export type BooleanDraft = {
  readonly operation: BooleanOperation;
  readonly targetBodyId: NodeId | null;
  readonly toolBodyIds: readonly NodeId[];
  readonly keepTools: boolean;
  readonly clearanceMm?: number | undefined;
};

export type BooleanPreviewStats = {
  readonly status: 'incomplete' | 'ok' | 'warning' | 'error';
  readonly bodyCountBefore: number;
  readonly bodyCountAfter: number;
  readonly volumeBeforeMm3: number | null;
  readonly volumeAfterMm3: number | null;
  readonly message: string | null;
};

/** Default draft when opening Boolean: first preselected valid body is target, rest are tools. */
export function defaultBooleanDraft(
  preselectedBodyIds: readonly NodeId[],
  availableBodyIds: readonly NodeId[],
): BooleanDraft {
  const valid = new Set(availableBodyIds);
  const picked: NodeId[] = [];
  for (const id of preselectedBodyIds) {
    if (valid.has(id) && !picked.includes(id)) {
      picked.push(id);
    }
  }
  const [first, ...rest] = picked;
  return {
    operation: 'union',
    targetBodyId: first ?? null,
    toolBodyIds: rest,
    keepTools: false,
  };
}

/** Creates an edit draft from an existing timeline BooleanFeature. */
export function draftFromBooleanFeature(feature: BooleanFeature): BooleanDraft {
  return {
    operation: feature.operation,
    targetBodyId: feature.targetBodyId,
    toolBodyIds: [...feature.toolBodyIds],
    keepTools: feature.keepTools,
  };
}

/** Assigns a picked body into the target or tool slot, keeping target and tools disjoint. */
export function applyBodyPick(
  draft: BooleanDraft,
  bodyId: NodeId,
  slot: 'auto' | BooleanPickSlot,
): BooleanDraft {
  if (slot === 'target' || (slot === 'auto' && draft.targetBodyId === null)) {
    return {
      ...draft,
      targetBodyId: bodyId,
      toolBodyIds: draft.toolBodyIds.filter((id) => id !== bodyId),
    };
  }
  if (bodyId === draft.targetBodyId) {
    return draft;
  }
  if (draft.toolBodyIds.includes(bodyId)) {
    return draft;
  }
  return {
    ...draft,
    toolBodyIds: [...draft.toolBodyIds, bodyId],
  };
}

/** Clears the target body slot. */
export function clearTargetBody(draft: BooleanDraft): BooleanDraft {
  return { ...draft, targetBodyId: null };
}

/** Removes one tool body from the tool list. */
export function removeToolBody(draft: BooleanDraft, bodyId: NodeId): BooleanDraft {
  return { ...draft, toolBodyIds: draft.toolBodyIds.filter((id) => id !== bodyId) };
}

/** True when a target and at least one distinct tool body are picked. */
export function canApplyBooleanDraft(draft: BooleanDraft): boolean {
  if (draft.targetBodyId === null || draft.toolBodyIds.length === 0) {
    return false;
  }
  return !draft.toolBodyIds.includes(draft.targetBodyId);
}

/** Next sequential timeline row label (`Boolean 1`, `Boolean 2`, ...). */
export function nextBooleanFeatureName(doc: ProjectDocument): string {
  const component = doc.nodes[doc.activeComponentId];
  const count =
    component?.kind === 'component'
      ? component.features.filter((feature) => feature.kind === 'boolean').length + 1
      : 1;
  return `Boolean ${String(count)}`;
}

/** Builds a temporary BooleanFeature for live kernel preview, or null if incomplete. */
export function buildBooleanPreviewFeature(
  draft: BooleanDraft,
  editingFeatureId?: NodeId | null,
): BooleanFeature | null {
  if (!canApplyBooleanDraft(draft) || draft.targetBodyId === null) {
    return null;
  }
  return {
    id: editingFeatureId ?? 'preview-boolean',
    name: 'Preview',
    suppressed: false,
    kind: 'boolean',
    operation: draft.operation,
    targetBodyId: draft.targetBodyId,
    toolBodyIds: [...draft.toolBodyIds],
    keepTools: draft.keepTools,
  };
}

/**
 * Commits one Boolean feature (or updates an existing one) in one store command:
 * one undo step and one timeline row.
 */
export function applyBooleanDraft(
  store: DocumentStore,
  draft: BooleanDraft,
  nextId: IdGenerator,
  editingFeatureId?: NodeId | null,
): { readonly featureId: NodeId; readonly name: string } | null {
  if (!canApplyBooleanDraft(draft) || draft.targetBodyId === null) {
    return null;
  }
  const doc = store.getDocument();
  if (editingFeatureId) {
    const component = doc.nodes[doc.activeComponentId];
    const current =
      component?.kind === 'component'
        ? component.features.find((item) => item.id === editingFeatureId)
        : undefined;
    if (current?.kind !== 'boolean') {
      return null;
    }
    const ok = store.dispatch(
      updateBooleanFeatureCommand(doc.activeComponentId, editingFeatureId, {
        operation: draft.operation,
        targetBodyId: draft.targetBodyId,
        toolBodyIds: [...draft.toolBodyIds],
        keepTools: draft.keepTools,
      }),
    );
    return ok ? { featureId: editingFeatureId, name: current.name } : null;
  }
  const featureId = nextId();
  const name = nextBooleanFeatureName(doc);
  const feature: BooleanFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'boolean',
    operation: draft.operation,
    targetBodyId: draft.targetBodyId,
    toolBodyIds: [...draft.toolBodyIds],
    keepTools: draft.keepTools,
  };
  const ok = store.dispatch(addFeatureCommand(doc.activeComponentId, feature));
  return ok ? { featureId, name } : null;
}

/** Formats the top StatusPill detail segment while Boolean is open. */
export function formatBooleanStatusHint(
  draft: BooleanDraft,
  bodies: readonly BooleanBodyOption[],
): string {
  const opLabel =
    draft.operation === 'union'
      ? 'Union'
      : draft.operation === 'subtract'
        ? 'Subtract'
        : 'Intersect';
  const nameOf = (id: NodeId): string => bodies.find((b) => b.featureId === id)?.name ?? id;
  if (draft.targetBodyId === null) {
    return `${opLabel} · pick target body`;
  }
  if (draft.toolBodyIds.length === 0) {
    return `${opLabel} · ${nameOf(draft.targetBodyId)} · pick tool body`;
  }
  const symbol = draft.operation === 'union' ? '+' : draft.operation === 'subtract' ? '−' : '∩';
  const toolText =
    draft.toolBodyIds.length === 1 && draft.toolBodyIds[0] !== undefined
      ? nameOf(draft.toolBodyIds[0])
      : `${String(draft.toolBodyIds.length)} tools`;
  return `${opLabel} · ${nameOf(draft.targetBodyId)} ${symbol} ${toolText}`;
}
