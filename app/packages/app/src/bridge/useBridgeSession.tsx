import { Suspense, useCallback, useMemo } from 'react';
import { flipSupportDirection } from '@3da/kernel';
import {
  useBridgeSession as useFeatureBridgeSession,
  useBridgeSessionState,
  type BridgeSessionBridge,
} from '../../../features/bridge-tool/src/useBridgeSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import { loadBridgeMeshChecker } from './bridgeMeshCheckLoader';
import {
  collectAllBridgeNodes,
  pickBridgeSketchNodeAt,
  type ResolvedBridgeNode,
} from './bridgePick';
import { commitBridgeDraft, readBridgePrefs, resolveBridgeLabel } from './bridgeSessionHelpers';
import { isSameBodyBridge, resolveBodyDisplayName } from './bridgeSupportHelpers';
import type { BridgePadBindings } from './bridgeChromeHelpers';
import { LazyBridgePanel } from './LazyBridgePanel';
import { useBridgeDerivedAndPreview, type BridgeSessionDeps } from './useBridgeDerived';

export type { BridgePadBindings } from './bridgeChromeHelpers';

function useBridgeAppBridge(deps: BridgeSessionDeps) {
  const {
    runtime,
    features,
    lastRebuild,
    meshes,
    camera,
    viewport,
    isTouchInput,
    onBeforeOpen,
    doc,
  } = deps;
  return useMemo<BridgeSessionBridge<ResolvedBridgeNode>>(
    () => ({
      onBeforeOpen,
      preloadMeshChecker: () => {
        void loadBridgeMeshChecker().catch(() => undefined);
      },
      readPrefs: readBridgePrefs,
      findWarningMessage: (featureId) => {
        const report = lastRebuild?.featureReports.find((r) => r.featureId === featureId);
        return report?.status === 'warning'
          ? (report.message ?? 'Bridge node missing · Re-pick node')
          : undefined;
      },
      collectAllNodes: (excludeFeatureId) =>
        collectAllBridgeNodes(doc, lastRebuild, meshes, excludeFeatureId),
      resolveNodeLabel: resolveBridgeLabel,
      isSameBody: isSameBodyBridge,
      pickNodeAt: (visibleNodes, pt) =>
        pickBridgeSketchNodeAt(visibleNodes, camera, viewport, pt, isTouchInput),
      flipDirection: flipSupportDirection,
      commitDraft: ({ draft, targetBodyIds, nextName }) => {
        if (!draft.nodeA || !draft.operation) return;
        commitBridgeDraft({
          runtime,
          features,
          draft,
          nodeA: draft.nodeA,
          nodeB: draft.mode === 'support' ? null : draft.nodeB,
          operation: draft.operation,
          targetBodyIds,
          nextName,
        });
      },
    }),
    [camera, doc, features, isTouchInput, lastRebuild, meshes, onBeforeOpen, runtime, viewport],
  );
}

/** App wrapper hosting the feature-owned Bridge session (`bridge-session`). */
export function useBridgeSession(deps: BridgeSessionDeps) {
  const host = useAppFeatureHost({
    runtime: deps.runtime,
    showToast: deps.showToast,
    setAppMode: deps.setAppMode,
  });
  const state = useBridgeSessionState<ResolvedBridgeNode>();
  const bridgeSupportEnabled = true;
  const derived = useBridgeDerivedAndPreview(
    deps,
    state.draft,
    bridgeSupportEnabled,
    state.setDraft,
  );
  const bridge = useBridgeAppBridge(deps);
  const core = useFeatureBridgeSession({
    host,
    doc: deps.doc,
    features: deps.features,
    state,
    bridgeSupportEnabled,
    derived,
    bridge,
  });

  useRegisterFeatureSession(deps.runtime.featureHostRegistry, {
    id: 'bridge-session',
    featureId: 'bridge-tool',
    modeId: 'part',
    lazy: false,
    isActive: () => core.open,
  });

  const renderPanel = useCallback(
    (pad: BridgePadBindings) => {
      if (!core.draft) return null;
      const selfIntersection = core.selfIntersection
        ? {
            bodyName: resolveBodyDisplayName(deps.doc, core.selfIntersection.bodyId),
            lengthMm: core.selfIntersection.lengthMm,
          }
        : null;
      return (
        <Suspense fallback={null}>
          <LazyBridgePanel
            {...pad}
            draft={core.draft}
            featureLabel={core.featureLabel}
            displayUnit={deps.doc.units.displayUnit}
            displayPrecision={deps.doc.units.precision}
            closedSketches={core.closedSketches}
            canJoin={core.canJoin}
            targetBodyCount={core.targetBodyIds.length}
            joinDisabledReason={core.canJoin ? undefined : 'Place a node on or in a body'}
            canApply={core.canApply && !pad.padInvalid}
            disabledReason={core.validationError}
            bridgeSupportEnabled={bridgeSupportEnabled}
            sameBodyDetected={core.sameBodyDetected}
            sameBodySelfIntersection={core.sameBodySelfIntersection}
            supportHitStatus={core.supportHitStatus}
            selfIntersection={selfIntersection}
            selfIntersectConfirmOpen={core.selfIntersectConfirmOpen}
            {...core.confirm}
            onUpdateDraft={core.updateDraft}
            onApply={pad.onApplyWithPad}
            onCancel={pad.onCancelWithPad}
          />
        </Suspense>
      );
    },
    [bridgeSupportEnabled, core, deps.doc],
  );

  return { ...core, renderPanel };
}

export type BridgeSession = ReturnType<typeof useBridgeSession>;
