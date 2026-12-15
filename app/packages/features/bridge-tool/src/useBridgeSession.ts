import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  BridgeFeature,
  Feature,
  FeatureHostContext,
  NodeId,
  ProjectDocument,
  WorkspaceBridgePrefs,
} from '@3da/core';
import type { SupportHitStatus } from './BridgeSupportControls';
import {
  createInitialBridgeDraft,
  draftFromBridgeFeature,
  nextBridgeFeatureName,
  type BridgeDraft,
  type BridgeSketchOption,
} from './types';

export type BridgeVisibleNodeShape = {
  readonly sketchId: NodeId;
  readonly pointId: NodeId;
  readonly label: string;
  readonly ownerBodyId: NodeId | null;
};

export type BridgeDerivedState<
  TNode extends BridgeVisibleNodeShape,
  THit,
  TSelfIntersect extends { readonly bodyId: NodeId | null; readonly lengthMm: number },
> = {
  readonly visibleNodes: readonly TNode[];
  readonly closedSketches: readonly BridgeSketchOption[];
  readonly resolvedA: TNode | null;
  readonly resolvedB: TNode | null;
  readonly distanceMm: number | null;
  readonly sameBodyDetected: boolean;
  readonly supportHit: THit | null;
  readonly supportHitStatus: SupportHitStatus;
  readonly selfIntersection: TSelfIntersect | null;
  readonly targetBodyIds: readonly NodeId[];
  readonly canJoin: boolean;
  readonly validationError: string | undefined;
  readonly sameBodySelfIntersection: boolean;
};

export type BridgeSessionBridge<TNode extends BridgeVisibleNodeShape> = {
  readonly onBeforeOpen: () => void;
  readonly preloadMeshChecker: () => void;
  readonly readPrefs: () => WorkspaceBridgePrefs;
  readonly findWarningMessage: (featureId: NodeId) => string | undefined;
  readonly collectAllNodes: (excludeFeatureId: NodeId) => readonly TNode[];
  readonly resolveNodeLabel: (
    nodes: readonly TNode[],
    ref: { readonly sketchId: NodeId; readonly pointId: NodeId },
    fallback: string,
  ) => string;
  readonly isSameBody: (a: TNode, b: TNode) => boolean;
  readonly pickNodeAt: (
    visibleNodes: readonly TNode[],
    pt: { readonly x: number; readonly y: number },
  ) => TNode | null;
  readonly flipDirection: (dir: BridgeDraft['direction']) => BridgeDraft['direction'];
  readonly commitDraft: (args: {
    readonly draft: BridgeDraft;
    readonly targetBodyIds: readonly NodeId[];
    readonly nextName: string;
  }) => void;
};

/** Phase-1 Bridge draft and UI selection state hook so app derived-preview stays unconditional. */
export function useBridgeSessionState<TNode extends BridgeVisibleNodeShape>() {
  const [draft, setDraft] = useState<BridgeDraft | null>(null);
  const [hoverNode, setHoverNode] = useState<TNode | null>(null);
  const [selfIntersectConfirmOpen, setSelfIntersectConfirmOpen] = useState(false);
  const latestDraftRef = useRef(draft);
  latestDraftRef.current = draft;
  return {
    draft,
    setDraft,
    hoverNode,
    setHoverNode,
    selfIntersectConfirmOpen,
    setSelfIntersectConfirmOpen,
    latestDraftRef,
  };
}

function applyOpenBridge<TNode extends BridgeVisibleNodeShape>(
  host: FeatureHostContext,
  bridge: BridgeSessionBridge<TNode>,
  visibleNodes: readonly TNode[],
  bridgeSupportEnabled: boolean,
  setDraft: (d: BridgeDraft | null) => void,
  existing?: BridgeFeature,
): void {
  bridge.onBeforeOpen();
  host.kernel.startKernel();
  bridge.preloadMeshChecker();
  host.viewport.setAppMode('model');
  const prefs = bridge.readPrefs();
  if (existing) {
    const warning = bridge.findWarningMessage(existing.id);
    const allNodes = bridge.collectAllNodes(existing.id);
    setDraft(
      draftFromBridgeFeature(existing, prefs, {
        nodeA: bridge.resolveNodeLabel(allNodes, existing.nodeA, 'Node 1 (missing)'),
        ...(existing.nodeB
          ? { nodeB: bridge.resolveNodeLabel(allNodes, existing.nodeB, 'Node 2 (missing)') }
          : {}),
        ...(warning ? { warning } : {}),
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
    const sameBody = bridgeSupportEnabled && bridge.isSameBody(n0, n1);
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

function useBridgeCanvasPick<TNode extends BridgeVisibleNodeShape>(
  bridge: BridgeSessionBridge<TNode>,
  visibleNodes: readonly TNode[],
  setDraft: (fn: (cur: BridgeDraft | null) => BridgeDraft | null) => void,
  setHoverNode: (node: TNode | null) => void,
) {
  const onCanvasHover = useCallback(
    (pt: { readonly x: number; readonly y: number }) => {
      setHoverNode(bridge.pickNodeAt(visibleNodes, pt));
    },
    [bridge, setHoverNode, visibleNodes],
  );
  const onCanvasClick = useCallback(
    (pt: { readonly x: number; readonly y: number }) => {
      const hit = bridge.pickNodeAt(visibleNodes, pt);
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
    [bridge, setDraft, visibleNodes],
  );
  return { onCanvasHover, onCanvasClick };
}

function useBridgeCommitFlow<TNode extends BridgeVisibleNodeShape>(args: {
  readonly doc: ProjectDocument;
  readonly bridge: BridgeSessionBridge<TNode>;
  readonly latestDraftRef: { readonly current: BridgeDraft | null };
  readonly canApply: boolean;
  readonly bridgeSupportEnabled: boolean;
  readonly targetBodyIds: readonly NodeId[];
  readonly selfIntersection: { readonly bodyId: NodeId | null; readonly lengthMm: number } | null;
  readonly sameBodySelfIntersection: boolean;
  readonly cancelDraft: () => void;
  readonly setSelfIntersectConfirmOpen: (open: boolean) => void;
  readonly setDraft: (fn: (cur: BridgeDraft | null) => BridgeDraft | null) => void;
}) {
  const {
    doc,
    bridge,
    latestDraftRef,
    canApply,
    bridgeSupportEnabled,
    targetBodyIds,
    selfIntersection,
    sameBodySelfIntersection,
    cancelDraft,
    setSelfIntersectConfirmOpen,
    setDraft,
  } = args;

  const commitNow = useCallback(() => {
    const cur = latestDraftRef.current;
    if (!cur || !canApply || !cur.nodeA || !cur.operation) return;
    if (cur.mode !== 'support' && !cur.nodeB) return;
    bridge.commitDraft({ draft: cur, targetBodyIds, nextName: nextBridgeFeatureName(doc) });
    cancelDraft();
  }, [bridge, canApply, cancelDraft, doc, latestDraftRef, targetBodyIds]);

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

  const confirm = useMemo(
    () => ({
      onConfirmKeep: () => {
        setSelfIntersectConfirmOpen(false);
        commitNow();
      },
      onConfirmFlipDirection: () => {
        setSelfIntersectConfirmOpen(false);
        setDraft((cur) => (cur ? { ...cur, direction: bridge.flipDirection(cur.direction) } : cur));
      },
      onConfirmCancel: () => {
        setSelfIntersectConfirmOpen(false);
      },
    }),
    [bridge, commitNow, setDraft, setSelfIntersectConfirmOpen],
  );

  return { applyDraft, confirm };
}

function useBridgeDraftHandlers<TNode extends BridgeVisibleNodeShape>(args: {
  readonly host: FeatureHostContext;
  readonly bridge: BridgeSessionBridge<TNode>;
  readonly visibleNodes: readonly TNode[];
  readonly bridgeSupportEnabled: boolean;
  readonly setSelfIntersectConfirmOpen: (open: boolean) => void;
  readonly setDraft: (
    fn: BridgeDraft | null | ((cur: BridgeDraft | null) => BridgeDraft | null),
  ) => void;
  readonly setHoverNode: (node: TNode | null) => void;
}) {
  const {
    host,
    bridge,
    visibleNodes,
    bridgeSupportEnabled,
    setSelfIntersectConfirmOpen,
    setDraft,
    setHoverNode,
  } = args;
  const cancelDraft = useCallback(() => {
    setSelfIntersectConfirmOpen(false);
    setDraft(null);
    setHoverNode(null);
    host.kernel.clearPreview();
  }, [host.kernel, setDraft, setHoverNode, setSelfIntersectConfirmOpen]);

  const openBridge = useCallback(
    (existing?: BridgeFeature) => {
      setSelfIntersectConfirmOpen(false);
      applyOpenBridge(host, bridge, visibleNodes, bridgeSupportEnabled, setDraft, existing);
    },
    [bridge, bridgeSupportEnabled, host, setDraft, setSelfIntersectConfirmOpen, visibleNodes],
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

/** Phase-2 Bridge session controller hook owned by `features/bridge-tool`. */
export function useBridgeSession<
  TNode extends BridgeVisibleNodeShape,
  THit,
  TSelfIntersect extends { readonly bodyId: NodeId | null; readonly lengthMm: number },
>(args: {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly features: readonly Feature[];
  readonly state: ReturnType<typeof useBridgeSessionState<TNode>>;
  readonly bridgeSupportEnabled: boolean;
  readonly derived: BridgeDerivedState<TNode, THit, TSelfIntersect>;
  readonly bridge: BridgeSessionBridge<TNode>;
}) {
  const { host, doc, features, state, bridgeSupportEnabled, derived, bridge } = args;
  const canApply = derived.validationError === undefined;
  const draftHandlers = useBridgeDraftHandlers({
    host,
    bridge,
    visibleNodes: derived.visibleNodes,
    bridgeSupportEnabled,
    setSelfIntersectConfirmOpen: state.setSelfIntersectConfirmOpen,
    setDraft: state.setDraft,
    setHoverNode: state.setHoverNode,
  });
  const canvasPick = useBridgeCanvasPick(
    bridge,
    derived.visibleNodes,
    state.setDraft,
    state.setHoverNode,
  );
  const { applyDraft, confirm } = useBridgeCommitFlow({
    doc,
    bridge,
    latestDraftRef: state.latestDraftRef,
    canApply,
    bridgeSupportEnabled,
    targetBodyIds: derived.targetBodyIds,
    selfIntersection: derived.selfIntersection,
    sameBodySelfIntersection: derived.sameBodySelfIntersection,
    cancelDraft: draftHandlers.cancelDraft,
    setSelfIntersectConfirmOpen: state.setSelfIntersectConfirmOpen,
    setDraft: state.setDraft,
  });
  const featureLabel = state.draft?.editingFeatureId
    ? (features.find((f) => f.id === state.draft?.editingFeatureId)?.name ?? 'Bridge')
    : nextBridgeFeatureName(doc);
  return {
    open: state.draft !== null,
    canOpen: bridgeSupportEnabled
      ? derived.visibleNodes.length >= 1
      : derived.visibleNodes.length >= 2,
    bridgeSupportEnabled,
    editingFeatureId: state.draft?.editingFeatureId ?? null,
    toolPreviewTone: 'add' as const,
    ...derived,
    draft: state.draft,
    hoverNode: state.hoverNode,
    canApply,
    featureLabel,
    confirm,
    selfIntersectConfirmOpen: state.selfIntersectConfirmOpen,
    ...draftHandlers,
    applyDraft,
    ...canvasPick,
    onCanvasHoverEnd: () => {
      state.setHoverNode(null);
    },
  };
}
