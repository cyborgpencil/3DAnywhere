import type { BridgeSupportDirection, NodeId, ProjectDocument } from '@3da/core';
import type { BridgeRayHitInfo, BridgeSelfIntersectionInfo } from '@3da/kernel';
import type { BridgeDraft, SupportHitStatus } from '../../../features/bridge-tool/src/index';
import type { ResolvedBridgeNode } from './bridgePick';

const DIR_LABELS: Readonly<Record<BridgeSupportDirection, string>> = {
  '-z': '−Z',
  '+z': '+Z',
  '-x': '−X',
  '+x': '+X',
  '-y': '−Y',
  '+y': '+Y',
};

const DIR_PHRASES: Readonly<Record<BridgeSupportDirection, string>> = {
  '-z': 'below',
  '+z': 'above',
  '-x': 'along −X',
  '+x': 'along +X',
  '-y': 'along −Y',
  '+y': 'along +Y',
};

/** True when both resolved Bridge nodes lie on or in the same single solid body (`bridge-09`). */
export function isSameBodyBridge(
  resolvedA: ResolvedBridgeNode | null,
  resolvedB: ResolvedBridgeNode | null,
): boolean {
  if (!resolvedA || !resolvedB) return false;
  if (resolvedA.sketchId === resolvedB.sketchId && resolvedA.pointId === resolvedB.pointId) {
    return false;
  }
  const idsA = resolvedA.ownerBodyIds;
  const idsB = resolvedB.ownerBodyIds;
  if (idsA.length === 0 || idsB.length === 0) return false;
  const combined = new Set([...idsA, ...idsB]);
  return combined.size === 1;
}

/**
 * True when a detected self-intersection occurs on the single body already
 * targeted by a Two-nodes same-body Bridge (so no blocking modal is needed).
 */
export function isSameBodySelfIntersection(args: {
  readonly sameBodyDetected: boolean;
  readonly targetBodyIds: readonly NodeId[];
  readonly selfIntersection: BridgeSelfIntersectionInfo | null;
}): boolean {
  if (!args.sameBodyDetected || !args.selfIntersection || args.targetBodyIds.length !== 1) {
    return false;
  }
  const ownBodyId = args.targetBodyIds[0];
  return (
    Boolean(ownBodyId) &&
    (args.selfIntersection.bodyId === null || args.selfIntersection.bodyId === ownBodyId)
  );
}

/** Resolves a human-readable `BodyNode` name from its originating feature ID. */
export function resolveBodyDisplayName(
  doc: ProjectDocument,
  bodyId: NodeId | null | undefined,
): string {
  if (!bodyId) return 'Body 1';
  const body = Object.values(doc.nodes).find(
    (n) => n.kind === 'body' && (n.sourceFeatureId === bodyId || n.id === bodyId),
  );
  return body?.name ?? 'Body 1';
}

export function supportDirectionLabel(dir: BridgeSupportDirection = '-z'): string {
  return DIR_LABELS[dir];
}

export function supportDirectionPhrase(dir: BridgeSupportDirection = '-z'): string {
  return DIR_PHRASES[dir];
}

/** Builds a deterministic key for the current Bridge tool preview parameters. */
export function buildBridgePreviewKey(
  draft: BridgeDraft | null,
  resolvedA: ResolvedBridgeNode | null,
  resolvedB: ResolvedBridgeNode | null,
): string | null {
  if (!draft || !resolvedA) return null;
  if (draft.mode !== 'support' && !resolvedB) return null;
  return JSON.stringify({
    mode: draft.mode,
    a: [resolvedA.sketchId, resolvedA.pointId, resolvedA.worldMm],
    b: resolvedB ? [resolvedB.sketchId, resolvedB.pointId, resolvedB.worldMm] : null,
    dir: draft.direction,
    gap: draft.breakawayGapMm,
    end: draft.contactEnd,
    prof: [
      draft.profileKind,
      draft.widthMm,
      draft.thicknessMm,
      draft.diameterMm,
      draft.customSketchId,
    ],
    rot: draft.rotationDeg,
    op: draft.operation,
  });
}

/** Summarizes the current Support-mode ray-cast status for the panel pill (`bridge-10`). */
export function buildSupportHitStatus(args: {
  readonly doc: ProjectDocument;
  readonly draft: BridgeDraft | null;
  readonly resolvedA: ResolvedBridgeNode | null;
  readonly supportPending: boolean;
  readonly supportHit: BridgeRayHitInfo | null;
}): SupportHitStatus {
  const { doc, draft, resolvedA, supportPending, supportHit } = args;
  if (!draft || draft.mode !== 'support' || !resolvedA) {
    return { state: 'idle' };
  }
  if (supportPending) {
    return { state: 'pending', label: 'Casting support ray…' };
  }
  if (supportHit) {
    const bodyName = resolveBodyDisplayName(doc, supportHit.targetBodyId ?? resolvedA.ownerBodyId);
    return {
      state: 'hit',
      label: `Hits ${bodyName} ${supportDirectionPhrase(draft.direction)}`,
    };
  }
  return {
    state: 'miss',
    label: `No face hit along ${supportDirectionLabel(draft.direction)}`,
  };
}

/** Builds the status-pill hint text for v1 Bridge (`bridgeSupport=false`) and Support/Same-body (`bridgeSupport=true`). */
export function buildBridgeHint(
  draft: BridgeDraft | null,
  options: {
    readonly bridgeSupportEnabled: boolean;
    readonly sameBodyDetected: boolean;
    readonly supportHitStatus: SupportHitStatus;
  },
): string {
  if (!draft) return '';
  if (!options.bridgeSupportEnabled) {
    return !draft.nodeA
      ? 'Bridge: pick node 1 of 2'
      : !draft.nodeB
        ? 'Bridge: pick node 2 of 2'
        : !draft.operation
          ? 'Bridge: choose New body or Join both bodies'
          : 'Bridge: press OK or Enter';
  }
  if (draft.mode === 'support') {
    if (!draft.nodeA) return 'Bridge Support · pick 1 overhang node';
    if (options.supportHitStatus.state === 'miss') {
      return `Bridge Support · ${options.supportHitStatus.label ?? 'no hit'}`;
    }
    if (options.supportHitStatus.state === 'pending') {
      return 'Bridge Support · casting ray…';
    }
    return `Bridge Support · ${options.supportHitStatus.label ?? 'press OK or Enter'}`;
  }
  if (!draft.nodeA) return 'Bridge: pick node 1 of 2';
  if (!draft.nodeB) return 'Bridge: pick node 2 of 2';
  if (options.sameBodyDetected) {
    return draft.operation === 'join'
      ? 'Same body detected (Join preselected)'
      : 'Same body detected (New body)';
  }
  return !draft.operation
    ? 'Bridge: choose New body or Join both bodies'
    : 'Bridge: press OK or Enter';
}
