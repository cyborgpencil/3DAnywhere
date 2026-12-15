import {
  DEFAULT_WORKSPACE_BRIDGE_PREFS,
  MIN_BRIDGE_LENGTH_MM,
  addFeatureCommand,
  addNodeCommand,
  findBodyForFeature,
  parseWorkspace,
  removeFeatureCommand,
  removeNodeCommand,
  setNodeVisibilityCommand,
  updateBooleanFeatureCommand,
  updateFeatureCommand,
  type BridgeFeature,
  type BridgeNodeRef,
  type Command,
  type Feature,
  type NodeId,
  type WorkspaceBridgePrefs,
} from '@3da/core';
import type { BridgeRayHitInfo } from '@3da/kernel';
import type { BridgeDraft } from '../../../features/bridge-tool/src/types';
import type { AppRuntime } from '../runtime';
import type { ResolvedBridgeNode } from './bridgePick';

const BRIDGE_PREFS_KEY = '3da.ui.bridgePrefs.v1';

export function readBridgePrefs(): WorkspaceBridgePrefs {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_WORKSPACE_BRIDGE_PREFS;
    const raw = localStorage.getItem(BRIDGE_PREFS_KEY);
    if (!raw) return DEFAULT_WORKSPACE_BRIDGE_PREFS;
    const parsed: unknown = JSON.parse(raw);
    return parseWorkspace({ bridgePrefs: parsed })?.bridgePrefs ?? DEFAULT_WORKSPACE_BRIDGE_PREFS;
  } catch {
    return DEFAULT_WORKSPACE_BRIDGE_PREFS;
  }
}

export function writeBridgePrefs(prefs: WorkspaceBridgePrefs): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BRIDGE_PREFS_KEY, JSON.stringify(prefs));
    }
  } catch {
    // Ignore storage quota or private-mode errors for workspace prefs.
  }
}

export function profileFromDraft(draft: BridgeDraft): BridgeFeature['profile'] | null {
  if (draft.profileKind === 'rect') {
    return { kind: 'rect', widthMm: draft.widthMm, thicknessMm: draft.thicknessMm };
  }
  if (draft.profileKind === 'round') {
    return { kind: 'round', diameterMm: draft.diameterMm };
  }
  return draft.customSketchId ? { kind: 'sketch', sketchId: draft.customSketchId } : null;
}

function validateProfileAndResult(
  draft: BridgeDraft,
  canJoin: boolean,
  joinDisabledReason: string,
): string | undefined {
  if (draft.profileKind === 'rect' && (!(draft.widthMm > 0) || !(draft.thicknessMm > 0))) {
    return 'Width and thickness must be positive.';
  }
  if (draft.profileKind === 'round' && !(draft.diameterMm > 0)) {
    return 'Diameter must be positive.';
  }
  if (draft.profileKind === 'sketch' && !draft.customSketchId) {
    return 'Pick a closed sketch profile.';
  }
  if (!draft.operation) return 'Choose New body or Join both bodies.';
  if (draft.operation === 'join' && !canJoin) return joinDisabledReason;
  return undefined;
}

function mapFeaturesForBridgeJoinPreview(
  features: readonly Feature[],
  editId: NodeId,
  synthetic: BridgeFeature,
): Feature[] {
  const editIdx = features.findIndex((f) => f.id === editId);
  const out: Feature[] = [];
  for (let i = 0; i < features.length; i += 1) {
    const f = features[i];
    if (!f) continue;
    if (f.id === editId) {
      out.push(synthetic);
      continue;
    }
    if (
      synthetic.operation === 'join' &&
      editIdx >= 0 &&
      i > editIdx &&
      f.kind === 'boolean' &&
      f.operation === 'union' &&
      f.toolBodyIds.includes(editId)
    ) {
      const remaining = f.toolBodyIds.filter((id) => id !== editId);
      if (remaining.length > 0) {
        out.push({ ...f, toolBodyIds: remaining });
      }
      continue;
    }
    out.push(f);
  }
  return out;
}

export function resolveBridgeValidationError(args: {
  readonly draft: BridgeDraft | null;
  readonly resolvedA: ResolvedBridgeNode | null;
  readonly resolvedB: ResolvedBridgeNode | null;
  readonly distanceMm: number | null;
  readonly supportHit: BridgeRayHitInfo | null;
  readonly supportPending: boolean;
  readonly canJoin: boolean;
  readonly joinDisabledReason: string;
}): string | undefined {
  const {
    draft,
    resolvedA,
    resolvedB,
    distanceMm,
    supportHit,
    supportPending,
    canJoin,
    joinDisabledReason,
  } = args;
  if (!draft) return undefined;
  if (draft.mode === 'support') {
    if (!draft.nodeA) return 'Pick overhang node.';
    if (!resolvedA) return 'Bridge node missing · Re-pick node';
    if (!Number.isFinite(draft.breakawayGapMm) || draft.breakawayGapMm < 0) {
      return 'Contact gap must be zero or positive.';
    }
    if (supportPending) return 'Casting support ray…';
    if (!supportHit) return `No face hit along ${draft.direction.toUpperCase()}.`;
    if (supportHit.distanceMm - draft.breakawayGapMm < MIN_BRIDGE_LENGTH_MM) {
      return 'Support length is too short after contact gap.';
    }
    return validateProfileAndResult(draft, canJoin, joinDisabledReason);
  }
  if (!draft.nodeA || !draft.nodeB) return 'Pick two sketch point nodes.';
  if (!resolvedA || !resolvedB) return 'Bridge node missing · Re-pick node';
  if (distanceMm === null || distanceMm < MIN_BRIDGE_LENGTH_MM) {
    return 'Bridge nodes are too close (min 0.1 mm).';
  }
  return validateProfileAndResult(draft, canJoin, joinDisabledReason);
}

export function buildBridgePreviewFeatures(args: {
  readonly draft: BridgeDraft;
  readonly features: readonly Feature[];
  readonly resolvedA: ResolvedBridgeNode;
  readonly resolvedB: ResolvedBridgeNode | null;
  readonly targetBodyIds: readonly NodeId[];
}): readonly Feature[] | null {
  const profile = profileFromDraft(args.draft);
  if (!profile) return null;
  const isSupport = args.draft.mode === 'support';
  const nodeB = args.resolvedB;
  if (!isSupport && !nodeB) return null;
  const synthetic: BridgeFeature = {
    id: args.draft.editingFeatureId ?? '__bridge-preview__',
    name: 'Bridge Preview',
    suppressed: false,
    kind: 'bridge',
    ...(isSupport
      ? {
          mode: 'support' as const,
          direction: args.draft.direction,
          breakawayGapMm: args.draft.breakawayGapMm,
          contactEnd: args.draft.contactEnd,
        }
      : nodeB
        ? { nodeB: { sketchId: nodeB.sketchId, pointId: nodeB.pointId } }
        : {}),
    nodeA: { sketchId: args.resolvedA.sketchId, pointId: args.resolvedA.pointId },
    profile,
    rotationDeg: args.draft.rotationDeg,
    operation: args.draft.operation ?? 'new-body',
    ...(args.targetBodyIds.length > 0 ? { targetBodyIds: args.targetBodyIds } : {}),
  };
  return args.draft.editingFeatureId
    ? mapFeaturesForBridgeJoinPreview(args.features, args.draft.editingFeatureId, synthetic)
    : [...args.features, synthetic];
}

function appendDownstreamBooleanJoinCleanup(
  cmds: Command[],
  componentId: NodeId,
  features: readonly Feature[],
  editId: NodeId,
): void {
  const editIdx = features.findIndex((f) => f.id === editId);
  if (editIdx < 0) return;
  for (let i = editIdx + 1; i < features.length; i += 1) {
    const f = features[i];
    if (f?.kind !== 'boolean' || f.operation !== 'union' || !f.toolBodyIds.includes(editId)) {
      continue;
    }
    const remaining = f.toolBodyIds.filter((id) => id !== editId);
    if (remaining.length === 0) {
      cmds.push(removeFeatureCommand(componentId, f.id));
    } else {
      cmds.push(updateBooleanFeatureCommand(componentId, f.id, { toolBodyIds: remaining }));
    }
  }
}

function appendEditBridgeCommands(
  cmds: Command[],
  doc: ReturnType<AppRuntime['store']['getDocument']>,
  runtime: AppRuntime,
  features: readonly Feature[],
  draft: BridgeDraft,
  patch: {
    readonly nodeA: BridgeNodeRef;
    readonly nodeB: BridgeNodeRef | null;
    readonly profile: BridgeFeature['profile'];
    readonly operation: 'new-body' | 'join';
    readonly targetBodyIds: readonly NodeId[];
  },
): string {
  const existing = features.find((f) => f.id === draft.editingFeatureId);
  const editId = draft.editingFeatureId ?? '';
  const isSupport = draft.mode === 'support';
  cmds.push(
    updateFeatureCommand(doc.activeComponentId, editId, {
      mode: isSupport ? 'support' : undefined,
      nodeA: patch.nodeA,
      nodeB: !isSupport && patch.nodeB ? patch.nodeB : undefined,
      direction: isSupport ? draft.direction : undefined,
      breakawayGapMm: isSupport ? draft.breakawayGapMm : undefined,
      contactEnd: isSupport ? draft.contactEnd : undefined,
      profile: patch.profile,
      rotationDeg: draft.rotationDeg,
      operation: patch.operation,
      targetBodyIds: patch.operation === 'join' ? patch.targetBodyIds : undefined,
    }),
  );
  const body = findBodyForFeature(doc, editId);
  if (patch.operation === 'join') {
    if (body) cmds.push(removeNodeCommand(body.id));
    appendDownstreamBooleanJoinCleanup(cmds, doc.activeComponentId, features, editId);
  } else if (!body && existing) {
    cmds.push(
      addNodeCommand({
        id: runtime.nextId(),
        kind: 'body',
        name: existing.name,
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        sourceFeatureId: existing.id,
      }),
    );
  }
  return `Edit ${existing?.name ?? 'Bridge'}`;
}

export function commitBridgeDraft(args: {
  readonly runtime: AppRuntime;
  readonly features: readonly Feature[];
  readonly draft: BridgeDraft;
  readonly nodeA: BridgeNodeRef;
  readonly nodeB: BridgeNodeRef | null;
  readonly operation: 'new-body' | 'join';
  readonly targetBodyIds: readonly NodeId[];
  readonly nextName: string;
}): void {
  const { runtime, features, draft, nodeA, nodeB, operation, targetBodyIds, nextName } = args;
  const profile = profileFromDraft(draft);
  if (!profile) return;
  const isSupport = draft.mode === 'support';
  if (!isSupport && !nodeB) return;
  const prevPrefs = readBridgePrefs();
  writeBridgePrefs({
    rectWidthMm: draft.profileKind === 'rect' ? draft.widthMm : prevPrefs.rectWidthMm,
    rectThicknessMm: draft.profileKind === 'rect' ? draft.thicknessMm : prevPrefs.rectThicknessMm,
    roundDiameterMm: draft.profileKind === 'round' ? draft.diameterMm : prevPrefs.roundDiameterMm,
  });
  const doc = runtime.store.getDocument();
  const cmds: Command[] = [];
  if (draft.editingFeatureId) {
    const label = appendEditBridgeCommands(cmds, doc, runtime, features, draft, {
      nodeA,
      nodeB,
      profile,
      operation,
      targetBodyIds,
    });
    runtime.store.dispatchBatch(label, cmds);
    return;
  }
  const featureId = runtime.nextId();
  cmds.push(
    addFeatureCommand(doc.activeComponentId, {
      id: featureId,
      kind: 'bridge',
      name: nextName,
      suppressed: false,
      ...(isSupport
        ? {
            mode: 'support' as const,
            direction: draft.direction,
            breakawayGapMm: draft.breakawayGapMm,
            contactEnd: draft.contactEnd,
          }
        : nodeB
          ? { nodeB }
          : {}),
      nodeA,
      profile,
      rotationDeg: draft.rotationDeg,
      operation,
      ...(operation === 'join' ? { targetBodyIds } : {}),
    }),
  );
  if (operation === 'new-body') {
    cmds.push(
      addNodeCommand({
        id: runtime.nextId(),
        kind: 'body',
        name: nextName,
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        sourceFeatureId: featureId,
      }),
    );
  }
  if (profile.kind === 'sketch') cmds.push(setNodeVisibilityCommand(profile.sketchId, false));
  runtime.store.dispatchBatch(nextName, cmds);
}

export function resolveBridgeTargetBodyIds(
  resolvedA: ResolvedBridgeNode | null,
  resolvedB: ResolvedBridgeNode | null,
  hitTargetBodyId?: NodeId | null,
): readonly NodeId[] {
  const ids: NodeId[] = [];
  const push = (id: NodeId | null | undefined): void => {
    if (id && !ids.includes(id)) ids.push(id);
  };
  for (const id of resolvedA?.ownerBodyIds ?? []) push(id);
  push(resolvedA?.ownerBodyId);
  for (const id of resolvedB?.ownerBodyIds ?? []) push(id);
  push(resolvedB?.ownerBodyId);
  push(hitTargetBodyId);
  return ids;
}

export function resolveBridgeLabel(
  visibleNodes: readonly ResolvedBridgeNode[],
  ref: BridgeNodeRef,
  fallback: string,
): string {
  return (
    visibleNodes.find((n) => n.sketchId === ref.sketchId && n.pointId === ref.pointId)?.label ??
    fallback
  );
}
