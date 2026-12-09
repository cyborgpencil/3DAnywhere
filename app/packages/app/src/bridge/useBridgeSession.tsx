import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import {
  MIN_BRIDGE_LENGTH_MM,
  type BridgeFeature,
  type CameraState,
  type Feature,
  type ProjectDocument,
} from '@3da/core';
import type { RebuildResult, TessellationQuality } from '@3da/kernel';
import { LazyBridgePanel } from './LazyBridgePanel';
import {
  createInitialBridgeDraft,
  draftFromBridgeFeature,
  nextBridgeFeatureName,
  type BridgeDraft,
} from '../../../features/bridge-tool/src/types';
import type { AppRuntime } from '../runtime';
import {
  collectClosedBridgeSketches,
  collectVisibleBridgeNodes,
  pickBridgeSketchNodeAt,
  type ResolvedBridgeNode,
} from './bridgePick';
import {
  buildBridgePreviewFeatures,
  commitBridgeDraft,
  readBridgePrefs,
  resolveBridgeLabel,
  resolveBridgeTargetBodyIds,
  resolveBridgeValidationError,
} from './bridgeSessionHelpers';

import type { BridgePadBindings } from './bridgeChromeHelpers';
export type { BridgePadBindings } from './bridgeChromeHelpers';

type BridgeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly features: readonly Feature[];
  readonly lastRebuild: RebuildResult | null;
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

function useBridgeDerivedAndPreview(deps: BridgeSessionDeps, draft: BridgeDraft | null) {
  const visibleNodes = useMemo(
    () => collectVisibleBridgeNodes(deps.doc, deps.lastRebuild),
    [deps.doc, deps.lastRebuild],
  );
  const closedSketches = useMemo(() => collectClosedBridgeSketches(deps.doc), [deps.doc]);
  const resolvedA = useMemo(
    () => findResolvedNode(visibleNodes, draft?.nodeA ?? null),
    [draft?.nodeA, visibleNodes],
  );
  const resolvedB = useMemo(
    () => findResolvedNode(visibleNodes, draft?.nodeB ?? null),
    [draft?.nodeB, visibleNodes],
  );
  const distanceMm = useMemo(
    () =>
      resolvedA && resolvedB
        ? Math.hypot(
            resolvedB.worldMm.x - resolvedA.worldMm.x,
            resolvedB.worldMm.y - resolvedA.worldMm.y,
            resolvedB.worldMm.z - resolvedA.worldMm.z,
          )
        : null,
    [resolvedA, resolvedB],
  );
  const targetBodyIds = useMemo(
    () => resolveBridgeTargetBodyIds(resolvedA, resolvedB),
    [resolvedA, resolvedB],
  );
  const canJoin = targetBodyIds.length > 0;
  const validationError = useMemo(
    () =>
      resolveBridgeValidationError({
        draft,
        resolvedA,
        resolvedB,
        distanceMm,
        canJoin,
        joinDisabledReason: 'Needs a body owning a node',
      }),
    [canJoin, distanceMm, draft, resolvedA, resolvedB],
  );
  useEffect(() => {
    if (
      !draft ||
      !resolvedA ||
      !resolvedB ||
      distanceMm === null ||
      distanceMm < MIN_BRIDGE_LENGTH_MM
    ) {
      if (draft) deps.rebuild.clearPreview();
      return;
    }
    const base = buildBridgePreviewFeatures({
      draft,
      features: deps.features,
      resolvedA,
      resolvedB,
      targetBodyIds,
    });
    if (!base) {
      deps.rebuild.clearPreview();
      return;
    }
    void deps.rebuild.toolPreview(base, 'preview').catch(() => undefined);
  }, [deps.features, deps.rebuild, distanceMm, draft, resolvedA, resolvedB, targetBodyIds]);

  return {
    visibleNodes,
    closedSketches,
    resolvedA,
    resolvedB,
    distanceMm,
    targetBodyIds,
    canJoin,
    validationError,
  };
}

function applyOpenBridge(
  deps: BridgeSessionDeps,
  visibleNodes: readonly ResolvedBridgeNode[],
  setDraft: (d: BridgeDraft | null) => void,
  existing?: BridgeFeature,
): void {
  deps.onBeforeOpen();
  deps.startKernel();
  deps.setAppMode('model');
  const prefs = readBridgePrefs();
  if (existing) {
    const report = deps.lastRebuild?.featureReports.find((r) => r.featureId === existing.id);
    setDraft(
      draftFromBridgeFeature(existing, prefs, {
        nodeA: resolveBridgeLabel(visibleNodes, existing.nodeA, 'Node 1 (missing)'),
        nodeB: resolveBridgeLabel(visibleNodes, existing.nodeB, 'Node 2 (missing)'),
        ...(report?.status === 'warning'
          ? { warning: report.message ?? 'Bridge node missing · Re-pick node' }
          : {}),
      }),
    );
    return;
  }
  const n0 = visibleNodes[0];
  const n1 = visibleNodes[1];
  setDraft(
    visibleNodes.length === 2 && n0 && n1
      ? createInitialBridgeDraft(
          prefs,
          { ref: { sketchId: n0.sketchId, pointId: n0.pointId }, label: n0.label },
          { ref: { sketchId: n1.sketchId, pointId: n1.pointId }, label: n1.label },
        )
      : createInitialBridgeDraft(prefs),
  );
}

function useBridgeCanvasAndApply(args: {
  readonly deps: BridgeSessionDeps;
  readonly visibleNodes: readonly ResolvedBridgeNode[];
  readonly latestDraftRef: { current: BridgeDraft | null };
  readonly canApply: boolean;
  readonly targetBodyIds: readonly string[];
  readonly cancelDraft: () => void;
  readonly setDraft: (
    fn: BridgeDraft | null | ((cur: BridgeDraft | null) => BridgeDraft | null),
  ) => void;
  readonly setHoverNode: (node: ResolvedBridgeNode | null) => void;
}) {
  const {
    deps,
    visibleNodes,
    latestDraftRef,
    canApply,
    targetBodyIds,
    cancelDraft,
    setDraft,
    setHoverNode,
  } = args;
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
      setDraft((cur) =>
        !cur
          ? cur
          : cur.activeSlot === 0 || !cur.nodeA
            ? {
                ...cur,
                nodeA: ref,
                nodeALabel: hit.label,
                activeSlot: 1,
                warningMessage: undefined,
              }
            : {
                ...cur,
                nodeB: ref,
                nodeBLabel: hit.label,
                activeSlot: 1,
                warningMessage: undefined,
              },
      );
    },
    [deps.camera, deps.isTouchInput, deps.viewport, setDraft, visibleNodes],
  );
  const applyDraft = useCallback(() => {
    const cur = latestDraftRef.current;
    if (!cur || !canApply || !cur.nodeA || !cur.nodeB || !cur.operation) return;
    commitBridgeDraft({
      runtime: deps.runtime,
      features: deps.features,
      draft: cur,
      nodeA: cur.nodeA,
      nodeB: cur.nodeB,
      operation: cur.operation,
      targetBodyIds,
      nextName: nextBridgeFeatureName(deps.runtime.store.getDocument()),
    });
    cancelDraft();
  }, [canApply, cancelDraft, deps.features, deps.runtime, latestDraftRef, targetBodyIds]);
  return { onCanvasHover, onCanvasClick, applyDraft };
}

type RenderBridgePanelArgs = {
  readonly draft: BridgeDraft | null;
  readonly pad: BridgePadBindings;
  readonly featureLabel: string;
  readonly doc: ProjectDocument;
  readonly closedSketches: readonly { readonly id: string; readonly name: string }[];
  readonly canJoin: boolean;
  readonly canApply: boolean;
  readonly validationError: string | undefined;
  readonly updateDraft: (patch: Partial<BridgeDraft>) => void;
};

function renderBridgePanel(args: RenderBridgePanelArgs): ReactElement | null {
  if (!args.draft) return null;
  const joinDisabledReason = args.canJoin ? undefined : 'Needs a body owning a node';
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
        joinDisabledReason={joinDisabledReason}
        canApply={args.canApply && !args.pad.padInvalid}
        disabledReason={args.validationError}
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
    canApply,
    validationError,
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
        canApply,
        validationError,
        updateDraft,
      }),
    [canApply, canJoin, closedSketches, doc, draft, featureLabel, updateDraft, validationError],
  );
}

/** React session hook managing node picking, live preview, apply/re-edit, and validation for Bridge v1. */
export function useBridgeSession(deps: BridgeSessionDeps) {
  const [draft, setDraft] = useState<BridgeDraft | null>(null);
  const [hoverNode, setHoverNode] = useState<ResolvedBridgeNode | null>(null);
  const latestDraftRef = useRef(draft);
  latestDraftRef.current = draft;
  const {
    visibleNodes,
    closedSketches,
    resolvedA,
    resolvedB,
    distanceMm,
    targetBodyIds,
    canJoin,
    validationError,
  } = useBridgeDerivedAndPreview(deps, draft);
  const canApply = validationError === undefined;
  const cancelDraft = useCallback(() => {
    setDraft(null);
    setHoverNode(null);
    deps.rebuild.clearPreview();
  }, [deps.rebuild]);
  const openBridge = useCallback(
    (existing?: BridgeFeature) => {
      applyOpenBridge(deps, visibleNodes, setDraft, existing);
    },
    [deps, visibleNodes],
  );
  const updateDraft = useCallback((patch: Partial<BridgeDraft>) => {
    setDraft((cur) => (cur ? { ...cur, ...patch } : cur));
  }, []);
  const { onCanvasHover, onCanvasClick, applyDraft } = useBridgeCanvasAndApply({
    deps,
    visibleNodes,
    latestDraftRef,
    canApply,
    targetBodyIds,
    cancelDraft,
    setDraft,
    setHoverNode,
  });
  const featureLabel = !draft?.editingFeatureId
    ? nextBridgeFeatureName(deps.doc)
    : (deps.features.find((f) => f.id === draft.editingFeatureId)?.name ?? 'Bridge');
  const renderPanel = useBridgePanelCallback({
    draft,
    featureLabel,
    doc: deps.doc,
    closedSketches,
    canJoin,
    canApply,
    validationError,
    updateDraft,
  });
  return {
    open: draft !== null,
    canOpen: visibleNodes.length >= 2,
    editingFeatureId: draft?.editingFeatureId ?? null,
    toolPreviewTone: 'add' as const,
    draft,
    visibleNodes,
    hoverNode,
    resolvedA,
    resolvedB,
    distanceMm,
    canApply,
    openBridge,
    updateDraft,
    applyDraft,
    cancelDraft,
    onCanvasHover,
    onCanvasHoverEnd: () => {
      setHoverNode(null);
    },
    onCanvasClick,
    renderPanel,
  };
}

export type BridgeSession = ReturnType<typeof useBridgeSession>;
