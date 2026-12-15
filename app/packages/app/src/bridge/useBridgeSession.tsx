import { Suspense, useCallback, useMemo, useRef, useState, type ReactElement } from 'react';
import { isFeatureEnabled, type BridgeFeature, type ProjectDocument } from '@3da/core';
import { flipSupportDirection, type BridgeSelfIntersectionInfo } from '@3da/kernel';
import { LazyBridgePanel } from './LazyBridgePanel';
import {
  createInitialBridgeDraft,
  draftFromBridgeFeature,
  nextBridgeFeatureName,
  type BridgeDraft,
  type BridgeSelfIntersectionPrompt,
  type SupportHitStatus,
} from '../../../features/bridge-tool/src/index';
import { loadBridgeMeshChecker } from './bridgeMeshCheckLoader';
import {
  collectAllBridgeNodes,
  pickBridgeSketchNodeAt,
  type ResolvedBridgeNode,
} from './bridgePick';
import { commitBridgeDraft, readBridgePrefs, resolveBridgeLabel } from './bridgeSessionHelpers';
import { isSameBodyBridge, resolveBodyDisplayName } from './bridgeSupportHelpers';
import type { BridgePadBindings } from './bridgeChromeHelpers';
import { useBridgeDerivedAndPreview, type BridgeSessionDeps } from './useBridgeDerived';

export type { BridgePadBindings } from './bridgeChromeHelpers';

function applyOpenBridge(
  deps: BridgeSessionDeps,
  visibleNodes: readonly ResolvedBridgeNode[],
  bridgeSupportEnabled: boolean,
  setDraft: (d: BridgeDraft | null) => void,
  existing?: BridgeFeature,
): void {
  deps.onBeforeOpen();
  deps.startKernel();
  void loadBridgeMeshChecker().catch(() => undefined);
  deps.setAppMode('model');
  const prefs = readBridgePrefs();
  if (existing) {
    const report = deps.lastRebuild?.featureReports.find((r) => r.featureId === existing.id);
    const allNodes = collectAllBridgeNodes(deps.doc, deps.lastRebuild, deps.meshes, existing.id);
    setDraft(
      draftFromBridgeFeature(existing, prefs, {
        nodeA: resolveBridgeLabel(allNodes, existing.nodeA, 'Node 1 (missing)'),
        ...(existing.nodeB
          ? { nodeB: resolveBridgeLabel(allNodes, existing.nodeB, 'Node 2 (missing)') }
          : {}),
        ...(report?.status === 'warning'
          ? { warning: report.message ?? 'Bridge node missing · Re-pick node' }
          : {}),
      }),
    );
    return;
  }
  const n0 = visibleNodes[0];
  const n1 = visibleNodes[1];
  if (bridgeSupportEnabled && visibleNodes.length === 1 && n0) {
    setDraft(
      createInitialBridgeDraft(
        prefs,
        { ref: { sketchId: n0.sketchId, pointId: n0.pointId }, label: n0.label },
        null,
        { mode: 'support', operation: n0.ownerBodyId ? 'join' : 'new-body', operationAuto: true },
      ),
    );
    return;
  }
  if (visibleNodes.length === 2 && n0 && n1) {
    const sameBody = bridgeSupportEnabled && isSameBodyBridge(n0, n1);
    setDraft(
      createInitialBridgeDraft(
        prefs,
        { ref: { sketchId: n0.sketchId, pointId: n0.pointId }, label: n0.label },
        { ref: { sketchId: n1.sketchId, pointId: n1.pointId }, label: n1.label },
        sameBody ? { operation: 'join', operationAuto: true } : undefined,
      ),
    );
    return;
  }
  setDraft(createInitialBridgeDraft(prefs));
}

function useBridgeCanvasPick(
  deps: BridgeSessionDeps,
  visibleNodes: readonly ResolvedBridgeNode[],
  setDraft: (fn: BridgeDraft | null | ((cur: BridgeDraft | null) => BridgeDraft | null)) => void,
  setHoverNode: (node: ResolvedBridgeNode | null) => void,
) {
  const onCanvasHover = useCallback(
    (pt: { readonly x: number; readonly y: number }) => {
      setHoverNode(
        pickBridgeSketchNodeAt(visibleNodes, deps.camera, deps.viewport, pt, deps.isTouchInput),
      );
    },
    [deps.camera, deps.isTouchInput, deps.viewport, setHoverNode, visibleNodes],
  );
  const onCanvasClick = useCallback(
    (pt: { readonly x: number; readonly y: number }) => {
      const hit = pickBridgeSketchNodeAt(
        visibleNodes,
        deps.camera,
        deps.viewport,
        pt,
        deps.isTouchInput,
      );
      if (!hit) return;
      const ref = { sketchId: hit.sketchId, pointId: hit.pointId };
      setDraft((cur) => {
        if (!cur) return cur;
        if (cur.mode === 'support') {
          return {
            ...cur,
            nodeA: ref,
            nodeALabel: hit.label,
            activeSlot: 0,
            warningMessage: undefined,
          };
        }
        return cur.activeSlot === 0 || !cur.nodeA
          ? { ...cur, nodeA: ref, nodeALabel: hit.label, activeSlot: 1, warningMessage: undefined }
          : { ...cur, nodeB: ref, nodeBLabel: hit.label, activeSlot: 1, warningMessage: undefined };
      });
    },
    [deps.camera, deps.isTouchInput, deps.viewport, setDraft, visibleNodes],
  );
  return { onCanvasHover, onCanvasClick };
}

function useBridgeCommitHandlers(args: {
  readonly deps: BridgeSessionDeps;
  readonly bridgeSupportEnabled: boolean;
  readonly latestDraftRef: { current: BridgeDraft | null };
  readonly canApply: boolean;
  readonly targetBodyIds: readonly string[];
  readonly selfIntersection: BridgeSelfIntersectionInfo | null;
  readonly sameBodySelfIntersection: boolean;
  readonly setSelfIntersectConfirmOpen: (open: boolean) => void;
  readonly cancelDraft: () => void;
}) {
  const {
    deps,
    bridgeSupportEnabled,
    latestDraftRef,
    canApply,
    targetBodyIds,
    selfIntersection,
    sameBodySelfIntersection,
    setSelfIntersectConfirmOpen,
    cancelDraft,
  } = args;
  const commitNow = useCallback(() => {
    const cur = latestDraftRef.current;
    if (!cur || !canApply || !cur.nodeA || !cur.operation) return;
    if (cur.mode !== 'support' && !cur.nodeB) return;
    commitBridgeDraft({
      runtime: deps.runtime,
      features: deps.features,
      draft: cur,
      nodeA: cur.nodeA,
      nodeB: cur.mode === 'support' ? null : cur.nodeB,
      operation: cur.operation,
      targetBodyIds,
      nextName: nextBridgeFeatureName(deps.runtime.store.getDocument()),
    });
    cancelDraft();
  }, [canApply, cancelDraft, deps.features, deps.runtime, latestDraftRef, targetBodyIds]);

  const applyDraft = useCallback(() => {
    const cur = latestDraftRef.current;
    if (!cur || !canApply) return;
    if (bridgeSupportEnabled && selfIntersection && !sameBodySelfIntersection) {
      setSelfIntersectConfirmOpen(true);
      return;
    }
    commitNow();
  }, [
    bridgeSupportEnabled,
    canApply,
    commitNow,
    latestDraftRef,
    sameBodySelfIntersection,
    selfIntersection,
    setSelfIntersectConfirmOpen,
  ]);

  return { commitNow, applyDraft };
}

type RenderBridgePanelArgs = {
  readonly draft: BridgeDraft | null;
  readonly pad: BridgePadBindings;
  readonly featureLabel: string;
  readonly doc: ProjectDocument;
  readonly closedSketches: readonly { readonly id: string; readonly name: string }[];
  readonly canJoin: boolean;
  readonly targetBodyCount: number;
  readonly canApply: boolean;
  readonly validationError: string | undefined;
  readonly bridgeSupportEnabled: boolean;
  readonly sameBodyDetected: boolean;
  readonly sameBodySelfIntersection: boolean;
  readonly supportHitStatus: SupportHitStatus;
  readonly selfIntersection: BridgeSelfIntersectionPrompt | null;
  readonly selfIntersectConfirmOpen: boolean;
  readonly onConfirmKeep: () => void;
  readonly onConfirmFlipDirection: () => void;
  readonly onConfirmCancel: () => void;
  readonly updateDraft: (patch: Partial<BridgeDraft>) => void;
};

function renderBridgePanel(args: RenderBridgePanelArgs): ReactElement | null {
  if (!args.draft) return null;
  const joinDisabledReason = args.canJoin ? undefined : 'Place a node on or in a body';
  return (
    <Suspense fallback={null}>
      <LazyBridgePanel
        {...args.pad}
        draft={args.draft}
        featureLabel={args.featureLabel}
        displayUnit={args.doc.units.displayUnit}
        displayPrecision={args.doc.units.precision}
        closedSketches={args.closedSketches}
        canJoin={args.canJoin}
        targetBodyCount={args.targetBodyCount}
        joinDisabledReason={joinDisabledReason}
        canApply={args.canApply && !args.pad.padInvalid}
        disabledReason={args.validationError}
        bridgeSupportEnabled={args.bridgeSupportEnabled}
        sameBodyDetected={args.sameBodyDetected}
        sameBodySelfIntersection={args.sameBodySelfIntersection}
        supportHitStatus={args.supportHitStatus}
        selfIntersection={args.selfIntersection}
        selfIntersectConfirmOpen={args.selfIntersectConfirmOpen}
        onConfirmKeep={args.onConfirmKeep}
        onConfirmFlipDirection={args.onConfirmFlipDirection}
        onConfirmCancel={args.onConfirmCancel}
        onUpdateDraft={args.updateDraft}
        onApply={args.pad.onApplyWithPad}
        onCancel={args.pad.onCancelWithPad}
      />
    </Suspense>
  );
}

function useBridgePanelCallback(args: Omit<RenderBridgePanelArgs, 'pad'>) {
  const {
    draft,
    featureLabel,
    doc,
    closedSketches,
    canJoin,
    targetBodyCount,
    canApply,
    validationError,
    bridgeSupportEnabled,
    sameBodyDetected,
    sameBodySelfIntersection,
    supportHitStatus,
    selfIntersection,
    selfIntersectConfirmOpen,
    onConfirmKeep,
    onConfirmFlipDirection,
    onConfirmCancel,
    updateDraft,
  } = args;
  return useCallback(
    (pad: BridgePadBindings): ReactElement | null =>
      renderBridgePanel({
        draft,
        pad,
        featureLabel,
        doc,
        closedSketches,
        canJoin,
        targetBodyCount,
        canApply,
        validationError,
        bridgeSupportEnabled,
        sameBodyDetected,
        sameBodySelfIntersection,
        supportHitStatus,
        selfIntersection,
        selfIntersectConfirmOpen,
        onConfirmKeep,
        onConfirmFlipDirection,
        onConfirmCancel,
        updateDraft,
      }),
    [
      bridgeSupportEnabled,
      canApply,
      canJoin,
      closedSketches,
      doc,
      draft,
      featureLabel,
      onConfirmCancel,
      onConfirmFlipDirection,
      onConfirmKeep,
      sameBodyDetected,
      sameBodySelfIntersection,
      selfIntersectConfirmOpen,
      selfIntersection,
      supportHitStatus,
      targetBodyCount,
      updateDraft,
      validationError,
    ],
  );
}

function useBridgeConfirmCallbacks(args: {
  readonly setSelfIntersectConfirmOpen: (open: boolean) => void;
  readonly commitNow: () => void;
  readonly setDraft: (fn: (cur: BridgeDraft | null) => BridgeDraft | null) => void;
}) {
  const { setSelfIntersectConfirmOpen, commitNow, setDraft } = args;
  return useMemo(
    () => ({
      onConfirmKeep: () => {
        setSelfIntersectConfirmOpen(false);
        commitNow();
      },
      onConfirmFlipDirection: () => {
        setSelfIntersectConfirmOpen(false);
        setDraft((cur) => (cur ? { ...cur, direction: flipSupportDirection(cur.direction) } : cur));
      },
      onConfirmCancel: () => {
        setSelfIntersectConfirmOpen(false);
      },
    }),
    [commitNow, setDraft, setSelfIntersectConfirmOpen],
  );
}

function useBridgeDraftActions(
  deps: BridgeSessionDeps,
  bridgeSupportEnabled: boolean,
  visibleNodes: readonly ResolvedBridgeNode[],
  setSelfIntersectConfirmOpen: (open: boolean) => void,
  setDraft: (fn: BridgeDraft | null | ((cur: BridgeDraft | null) => BridgeDraft | null)) => void,
  setHoverNode: (node: ResolvedBridgeNode | null) => void,
) {
  const cancelDraft = useCallback(() => {
    setSelfIntersectConfirmOpen(false);
    setDraft(null);
    setHoverNode(null);
    deps.rebuild.clearPreview();
  }, [deps.rebuild, setDraft, setHoverNode, setSelfIntersectConfirmOpen]);
  const openBridge = useCallback(
    (existing?: BridgeFeature) => {
      setSelfIntersectConfirmOpen(false);
      applyOpenBridge(deps, visibleNodes, bridgeSupportEnabled, setDraft, existing);
    },
    [bridgeSupportEnabled, deps, setDraft, setSelfIntersectConfirmOpen, visibleNodes],
  );
  const updateDraft = useCallback(
    (patch: Partial<BridgeDraft>) => {
      setSelfIntersectConfirmOpen(false);
      setDraft((cur) => (cur ? { ...cur, ...patch } : cur));
    },
    [setDraft, setSelfIntersectConfirmOpen],
  );
  return { cancelDraft, openBridge, updateDraft };
}

function packBridgeSession(args: {
  readonly draft: BridgeDraft | null;
  readonly bridgeSupportEnabled: boolean;
  readonly hoverNode: ResolvedBridgeNode | null;
  readonly canApply: boolean;
  readonly derived: ReturnType<typeof useBridgeDerivedAndPreview>;
  readonly openBridge: (existing?: BridgeFeature) => void;
  readonly updateDraft: (patch: Partial<BridgeDraft>) => void;
  readonly applyDraft: () => void;
  readonly cancelDraft: () => void;
  readonly onCanvasHover: (pt: { readonly x: number; readonly y: number }) => void;
  readonly onCanvasClick: (pt: { readonly x: number; readonly y: number }) => void;
  readonly setHoverNode: (node: ResolvedBridgeNode | null) => void;
  readonly renderPanel: (pad: BridgePadBindings) => ReactElement | null;
}) {
  const { draft, bridgeSupportEnabled, derived } = args;
  return {
    open: draft !== null,
    canOpen: bridgeSupportEnabled
      ? derived.visibleNodes.length >= 1
      : derived.visibleNodes.length >= 2,
    bridgeSupportEnabled,
    editingFeatureId: draft?.editingFeatureId ?? null,
    toolPreviewTone: 'add' as const,
    draft,
    visibleNodes: derived.visibleNodes,
    hoverNode: args.hoverNode,
    resolvedA: derived.resolvedA,
    resolvedB: derived.resolvedB,
    distanceMm: derived.distanceMm,
    sameBodyDetected: derived.sameBodyDetected,
    supportHit: derived.supportHit,
    supportHitStatus: derived.supportHitStatus,
    selfIntersection: derived.selfIntersection,
    canApply: args.canApply,
    openBridge: args.openBridge,
    updateDraft: args.updateDraft,
    applyDraft: args.applyDraft,
    cancelDraft: args.cancelDraft,
    onCanvasHover: args.onCanvasHover,
    onCanvasHoverEnd: () => {
      args.setHoverNode(null);
    },
    onCanvasClick: args.onCanvasClick,
    renderPanel: args.renderPanel,
  };
}

function resolveBridgeFeatureLabel(deps: BridgeSessionDeps, draft: BridgeDraft | null): string {
  if (!draft?.editingFeatureId) return nextBridgeFeatureName(deps.doc);
  return deps.features.find((f) => f.id === draft.editingFeatureId)?.name ?? 'Bridge';
}

function buildSelfIntersectPrompt(
  doc: ProjectDocument,
  info: BridgeSelfIntersectionInfo | null,
): BridgeSelfIntersectionPrompt | null {
  return info
    ? { bodyName: resolveBodyDisplayName(doc, info.bodyId), lengthMm: info.lengthMm }
    : null;
}

/** React session hook managing node picking, Support ray-casting, live preview, and validation for Bridge. */
export function useBridgeSession(deps: BridgeSessionDeps) {
  const [draft, setDraft] = useState<BridgeDraft | null>(null);
  const [hoverNode, setHoverNode] = useState<ResolvedBridgeNode | null>(null);
  const [selfIntersectConfirmOpen, setSelfIntersectConfirmOpen] = useState(false);
  const latestDraftRef = useRef(draft);
  latestDraftRef.current = draft;
  const bridgeSupportEnabled = isFeatureEnabled('bridgeSupport');
  const derived = useBridgeDerivedAndPreview(deps, draft, bridgeSupportEnabled, setDraft);
  const canApply = derived.validationError === undefined;
  const { cancelDraft, openBridge, updateDraft } = useBridgeDraftActions(
    deps,
    bridgeSupportEnabled,
    derived.visibleNodes,
    setSelfIntersectConfirmOpen,
    setDraft,
    setHoverNode,
  );
  const { onCanvasHover, onCanvasClick } = useBridgeCanvasPick(
    deps,
    derived.visibleNodes,
    setDraft,
    setHoverNode,
  );
  const { commitNow, applyDraft } = useBridgeCommitHandlers({
    deps,
    bridgeSupportEnabled,
    latestDraftRef,
    canApply,
    targetBodyIds: derived.targetBodyIds,
    selfIntersection: derived.selfIntersection,
    sameBodySelfIntersection: derived.sameBodySelfIntersection,
    setSelfIntersectConfirmOpen,
    cancelDraft,
  });
  const confirm = useBridgeConfirmCallbacks({ setSelfIntersectConfirmOpen, commitNow, setDraft });
  const selfIntersectPrompt = useMemo(
    () => buildSelfIntersectPrompt(deps.doc, derived.selfIntersection),
    [deps.doc, derived.selfIntersection],
  );
  const renderPanel = useBridgePanelCallback({
    draft,
    featureLabel: resolveBridgeFeatureLabel(deps, draft),
    doc: deps.doc,
    closedSketches: derived.closedSketches,
    canJoin: derived.canJoin,
    targetBodyCount: derived.targetBodyIds.length,
    canApply,
    validationError: derived.validationError,
    bridgeSupportEnabled,
    sameBodyDetected: derived.sameBodyDetected,
    sameBodySelfIntersection: derived.sameBodySelfIntersection,
    supportHitStatus: derived.supportHitStatus,
    selfIntersection: selfIntersectPrompt,
    selfIntersectConfirmOpen,
    ...confirm,
    updateDraft,
  });
  return packBridgeSession({
    draft,
    bridgeSupportEnabled,
    hoverNode,
    canApply,
    derived,
    openBridge,
    updateDraft,
    applyDraft,
    cancelDraft,
    onCanvasHover,
    onCanvasClick,
    setHoverNode,
    renderPanel,
  });
}

export type BridgeSession = ReturnType<typeof useBridgeSession>;
