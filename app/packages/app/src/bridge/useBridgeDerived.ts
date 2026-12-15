import { useEffect, useMemo, useState } from 'react';
import {
  MIN_BRIDGE_LENGTH_MM,
  type CameraState,
  type Feature,
  type ProjectDocument,
} from '@3da/core';
import type {
  BridgeRayHitInfo,
  BridgeSelfIntersectionInfo,
  RebuildResult,
  TessellationQuality,
} from '@3da/kernel';
import type { BridgeDraft } from '../../../features/bridge-tool/src/index';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { getLoadedBridgeMeshChecker, loadBridgeMeshChecker } from './bridgeMeshCheckLoader';
import {
  collectAllBridgeNodes,
  collectClosedBridgeSketches,
  collectVisibleBridgeNodes,
  type ResolvedBridgeNode,
} from './bridgePick';
import {
  buildBridgePreviewFeatures,
  resolveBridgeTargetBodyIds,
  resolveBridgeValidationError,
} from './bridgeSessionHelpers';
import {
  buildBridgePreviewKey,
  buildSupportHitStatus,
  isSameBodyBridge,
  isSameBodySelfIntersection,
} from './bridgeSupportHelpers';

export type BridgeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly features: readonly Feature[];
  readonly lastRebuild: RebuildResult | null;
  readonly meshes?: readonly BodyMeshView[] | undefined;
  readonly toolPreviewResult?: RebuildResult | null | undefined;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly isTouchInput: boolean;
  readonly rebuild: {
    readonly toolPreview: (
      features: readonly Feature[],
      quality?: TessellationQuality,
    ) => Promise<unknown>;
    readonly clearPreview: () => void;
  };
  readonly setAppMode: (mode: 'sketch' | '3d-view' | 'model') => void;
  readonly startKernel: () => void;
  readonly onBeforeOpen: () => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function findResolvedNode(
  visibleNodes: readonly ResolvedBridgeNode[],
  ref: { readonly sketchId: string; readonly pointId: string } | null,
): ResolvedBridgeNode | null {
  if (!ref) return null;
  return visibleNodes.find((n) => n.sketchId === ref.sketchId && n.pointId === ref.pointId) ?? null;
}

function useAutoBridgeResultSync(args: {
  readonly bridgeSupportEnabled: boolean;
  readonly draft: BridgeDraft | null;
  readonly sameBodyDetected: boolean;
  readonly canJoin: boolean;
  readonly setDraft: (fn: (cur: BridgeDraft | null) => BridgeDraft | null) => void;
}): void {
  const { bridgeSupportEnabled, draft, sameBodyDetected, canJoin, setDraft } = args;
  useEffect(() => {
    if (!bridgeSupportEnabled || !draft || draft.operationTouchedByUser) return;
    if (draft.mode === 'support') {
      const desired = draft.breakawayGapMm > 0 ? 'new-body' : canJoin ? 'join' : 'new-body';
      if (draft.operation !== desired || !draft.operationAuto) {
        setDraft((cur) => (cur ? { ...cur, operation: desired, operationAuto: true } : cur));
      }
      return;
    }
    if (sameBodyDetected && (draft.operation !== 'join' || !draft.operationAuto)) {
      setDraft((cur) => (cur ? { ...cur, operation: 'join', operationAuto: true } : cur));
    } else if (!sameBodyDetected && draft.operationAuto && draft.operation !== null) {
      setDraft((cur) => (cur ? { ...cur, operation: null, operationAuto: false } : cur));
    }
  }, [bridgeSupportEnabled, canJoin, draft, sameBodyDetected, setDraft]);
}

function useBridgePreviewEffect(args: {
  readonly deps: BridgeSessionDeps;
  readonly draft: BridgeDraft | null;
  readonly resolvedA: ResolvedBridgeNode | null;
  readonly resolvedB: ResolvedBridgeNode | null;
  readonly distanceMm: number | null;
  readonly supportMode: boolean;
  readonly previewKey: string | null;
  readonly setSettledPreviewKey: (key: string | null) => void;
}): void {
  const {
    deps,
    draft,
    resolvedA,
    resolvedB,
    distanceMm,
    supportMode,
    previewKey,
    setSettledPreviewKey,
  } = args;
  useEffect(() => {
    const validNodes = supportMode
      ? Boolean(resolvedA)
      : Boolean(
          resolvedA && resolvedB && distanceMm !== null && distanceMm >= MIN_BRIDGE_LENGTH_MM,
        );
    if (!draft || !validNodes || !resolvedA || !previewKey) {
      if (draft) deps.rebuild.clearPreview();
      return;
    }
    const base = buildBridgePreviewFeatures({
      draft,
      features: deps.features,
      resolvedA,
      resolvedB: supportMode ? null : resolvedB,
      targetBodyIds: resolveBridgeTargetBodyIds(resolvedA, supportMode ? null : resolvedB),
    });
    if (!base) {
      deps.rebuild.clearPreview();
      return;
    }
    let cancelled = false;
    void deps.rebuild
      .toolPreview(base, 'preview')
      .then(() => {
        if (!cancelled) setSettledPreviewKey(previewKey);
      })
      .catch(() => {
        if (!cancelled) setSettledPreviewKey(previewKey);
      });
    return () => {
      cancelled = true;
    };
  }, [
    deps.features,
    deps.rebuild,
    distanceMm,
    draft,
    previewKey,
    resolvedA,
    resolvedB,
    setSettledPreviewKey,
    supportMode,
  ]);
}

function useBridgeMeshCheckerLoaded(draft: BridgeDraft | null): boolean {
  const [meshCheckReady, setMeshCheckReady] = useState(() => getLoadedBridgeMeshChecker() !== null);
  useEffect(() => {
    if (!draft || meshCheckReady) return undefined;
    let active = true;
    void loadBridgeMeshChecker().then(
      () => {
        if (active) setMeshCheckReady(true);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [draft, meshCheckReady]);
  return meshCheckReady;
}

function computeBridgeNodeDistanceMm(
  resolvedA: ResolvedBridgeNode | null,
  resolvedB: ResolvedBridgeNode | null,
): number | null {
  if (!resolvedA || !resolvedB) return null;
  return Math.hypot(
    resolvedB.worldMm.x - resolvedA.worldMm.x,
    resolvedB.worldMm.y - resolvedA.worldMm.y,
    resolvedB.worldMm.z - resolvedA.worldMm.z,
  );
}

function useBridgeNodesAndPreviewReports(
  deps: BridgeSessionDeps,
  draft: BridgeDraft | null,
  bridgeSupportEnabled: boolean,
) {
  const [settledPreviewKey, setSettledPreviewKey] = useState<string | null>(null);
  const meshCheckReady = useBridgeMeshCheckerLoaded(draft);
  const checker = meshCheckReady ? getLoadedBridgeMeshChecker() : null;
  const excludeFeatureId = draft?.editingFeatureId ?? null;
  const visibleNodes = useMemo(
    () =>
      collectVisibleBridgeNodes(deps.doc, deps.lastRebuild, deps.meshes, excludeFeatureId, checker),
    [deps.doc, deps.lastRebuild, deps.meshes, excludeFeatureId, checker],
  );
  const allNodes = useMemo(
    () => collectAllBridgeNodes(deps.doc, deps.lastRebuild, deps.meshes, excludeFeatureId, checker),
    [deps.doc, deps.lastRebuild, deps.meshes, excludeFeatureId, checker],
  );
  const closedSketches = useMemo(() => collectClosedBridgeSketches(deps.doc), [deps.doc]);
  const resolvedA = useMemo(
    () => findResolvedNode(allNodes, draft?.nodeA ?? null),
    [allNodes, draft?.nodeA],
  );
  const resolvedB = useMemo(
    () => findResolvedNode(allNodes, draft?.nodeB ?? null),
    [allNodes, draft?.nodeB],
  );
  const supportMode = bridgeSupportEnabled && draft?.mode === 'support';
  const sameBodyDetected = useMemo(
    () => bridgeSupportEnabled && !supportMode && isSameBodyBridge(resolvedA, resolvedB),
    [bridgeSupportEnabled, resolvedA, resolvedB, supportMode],
  );
  const distanceMm = useMemo(
    () => computeBridgeNodeDistanceMm(resolvedA, resolvedB),
    [resolvedA, resolvedB],
  );
  const previewKey = useMemo(
    () => buildBridgePreviewKey(draft, resolvedA, resolvedB),
    [draft, resolvedA, resolvedB],
  );
  const previewFeatureId = draft?.editingFeatureId ?? '__bridge-preview__';
  const previewReport = useMemo(
    () => deps.toolPreviewResult?.featureReports.find((r) => r.featureId === previewFeatureId),
    [deps.toolPreviewResult, previewFeatureId],
  );
  const supportPending = Boolean(supportMode && resolvedA && previewKey !== settledPreviewKey);
  const supportHit: BridgeRayHitInfo | null =
    supportMode && !supportPending ? (previewReport?.bridgeHit ?? null) : null;
  const selfIntersection: BridgeSelfIntersectionInfo | null =
    bridgeSupportEnabled && !supportPending
      ? (previewReport?.bridgeSelfIntersection ?? null)
      : null;
  useBridgePreviewEffect({
    deps,
    draft,
    resolvedA,
    resolvedB,
    distanceMm,
    supportMode,
    previewKey,
    setSettledPreviewKey,
  });
  return {
    visibleNodes,
    closedSketches,
    resolvedA,
    resolvedB,
    supportMode,
    sameBodyDetected,
    distanceMm,
    supportPending,
    supportHit,
    selfIntersection,
  };
}

/** Derives resolved nodes, live Support ray-hit, self-intersection, auto-Join state, and validation. */
export function useBridgeDerivedAndPreview(
  deps: BridgeSessionDeps,
  draft: BridgeDraft | null,
  bridgeSupportEnabled: boolean,
  setDraft: (fn: (cur: BridgeDraft | null) => BridgeDraft | null) => void,
) {
  const base = useBridgeNodesAndPreviewReports(deps, draft, bridgeSupportEnabled);
  const targetBodyIds = useMemo(
    () =>
      resolveBridgeTargetBodyIds(
        base.resolvedA,
        base.supportMode ? null : base.resolvedB,
        base.supportMode ? (base.supportHit?.targetBodyId ?? null) : null,
      ),
    [base.resolvedA, base.resolvedB, base.supportHit?.targetBodyId, base.supportMode],
  );
  const canJoin = targetBodyIds.length > 0;
  useAutoBridgeResultSync({
    bridgeSupportEnabled,
    draft,
    sameBodyDetected: base.sameBodyDetected,
    canJoin,
    setDraft,
  });
  const supportHitStatus = useMemo(
    () =>
      buildSupportHitStatus({
        doc: deps.doc,
        draft,
        resolvedA: base.resolvedA,
        supportPending: base.supportPending,
        supportHit: base.supportHit,
      }),
    [base.resolvedA, base.supportHit, base.supportPending, deps.doc, draft],
  );
  const validationError = useMemo(
    () =>
      resolveBridgeValidationError({
        draft,
        resolvedA: base.resolvedA,
        resolvedB: base.resolvedB,
        distanceMm: base.distanceMm,
        supportHit: base.supportHit,
        supportPending: base.supportPending,
        canJoin,
        joinDisabledReason: 'Place a node on or in a body',
      }),
    [
      base.distanceMm,
      base.resolvedA,
      base.resolvedB,
      base.supportHit,
      base.supportPending,
      canJoin,
      draft,
    ],
  );
  const sameBodySelfIntersection = useMemo(
    () =>
      isSameBodySelfIntersection({
        sameBodyDetected: base.sameBodyDetected,
        targetBodyIds,
        selfIntersection: base.selfIntersection,
      }),
    [base.sameBodyDetected, base.selfIntersection, targetBodyIds],
  );

  return {
    ...base,
    targetBodyIds,
    canJoin,
    supportHitStatus,
    validationError,
    sameBodySelfIntersection,
  };
}
