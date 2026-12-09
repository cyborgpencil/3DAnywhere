import {
  DEFAULT_WORKSPACE_BRIDGE_PREFS,
  MIN_BRIDGE_LENGTH_MM,
  addFeatureCommand,
  addNodeCommand,
  findBodyForFeature,
  parseWorkspace,
  removeNodeCommand,
  setNodeVisibilityCommand,
  updateFeatureCommand,
  type BridgeFeature,
  type BridgeNodeRef,
  type Command,
  type Feature,
  type NodeId,
  type WorkspaceBridgePrefs,
} from '@3da/core';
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

export function resolveBridgeValidationError(args: {
  readonly draft: BridgeDraft | null;
  readonly resolvedA: ResolvedBridgeNode | null;
  readonly resolvedB: ResolvedBridgeNode | null;
  readonly distanceMm: number | null;
  readonly canJoin: boolean;
  readonly joinDisabledReason: string;
}): string | undefined {
  const { draft, resolvedA, resolvedB, distanceMm, canJoin, joinDisabledReason } = args;
  if (!draft) return undefined;
  if (!draft.nodeA || !draft.nodeB) return 'Pick two sketch point nodes.';
  if (!resolvedA || !resolvedB) return 'Bridge node missing · Re-pick node';
  if (distanceMm === null || distanceMm < MIN_BRIDGE_LENGTH_MM) {
    return 'Bridge nodes are too close (min 0.1 mm).';
  }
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

export function buildBridgePreviewFeatures(args: {
  readonly draft: BridgeDraft;
  readonly features: readonly Feature[];
  readonly resolvedA: ResolvedBridgeNode;
  readonly resolvedB: ResolvedBridgeNode;
  readonly targetBodyIds: readonly NodeId[];
}): readonly Feature[] | null {
  const profile = profileFromDraft(args.draft);
  if (!profile) return null;
  const synthetic: BridgeFeature = {
    id: args.draft.editingFeatureId ?? '__bridge-preview__',
    name: 'Bridge Preview',
    suppressed: false,
    kind: 'bridge',
    nodeA: { sketchId: args.resolvedA.sketchId, pointId: args.resolvedA.pointId },
    nodeB: { sketchId: args.resolvedB.sketchId, pointId: args.resolvedB.pointId },
    profile,
    rotationDeg: args.draft.rotationDeg,
    operation: args.draft.operation ?? 'new-body',
    ...(args.targetBodyIds.length > 0 ? { targetBodyIds: args.targetBodyIds } : {}),
  };
  return args.draft.editingFeatureId
    ? args.features.map((f) => (f.id === args.draft.editingFeatureId ? synthetic : f))
    : [...args.features, synthetic];
}

function appendEditBridgeCommands(
  cmds: Command[],
  doc: ReturnType<AppRuntime['store']['getDocument']>,
  runtime: AppRuntime,
  features: readonly Feature[],
  draft: BridgeDraft,
  patch: {
    readonly nodeA: BridgeNodeRef;
    readonly nodeB: BridgeNodeRef;
    readonly profile: BridgeFeature['profile'];
    readonly operation: 'new-body' | 'join';
    readonly targetBodyIds: readonly NodeId[];
  },
): string {
  const existing = features.find((f) => f.id === draft.editingFeatureId);
  const editId = draft.editingFeatureId ?? '';
  cmds.push(
    updateFeatureCommand(doc.activeComponentId, editId, {
      nodeA: patch.nodeA,
      nodeB: patch.nodeB,
      profile: patch.profile,
      rotationDeg: draft.rotationDeg,
      operation: patch.operation,
      targetBodyIds: patch.operation === 'join' ? patch.targetBodyIds : undefined,
    }),
  );
  const body = findBodyForFeature(doc, editId);
  if (patch.operation === 'join' && body) {
    cmds.push(removeNodeCommand(body.id));
  } else if (patch.operation === 'new-body' && !body && existing) {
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
  readonly nodeB: BridgeNodeRef;
  readonly operation: 'new-body' | 'join';
  readonly targetBodyIds: readonly NodeId[];
  readonly nextName: string;
}): void {
  const { runtime, features, draft, nodeA, nodeB, operation, targetBodyIds, nextName } = args;
  const profile = profileFromDraft(draft);
  if (!profile) return;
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
      nodeA,
      nodeB,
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
): readonly NodeId[] {
  const ids: NodeId[] = [];
  if (resolvedA?.ownerBodyId) ids.push(resolvedA.ownerBodyId);
  if (resolvedB?.ownerBodyId && !ids.includes(resolvedB.ownerBodyId)) {
    ids.push(resolvedB.ownerBodyId);
  }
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
