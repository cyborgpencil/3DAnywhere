import { useMemo } from 'react';
import type { Feature, ModelSelectionRef, NodeId } from '@3da/core';
import { pickOpenTargetSketch } from '../../../features/extrude/src/index';
import {
  useExtrudeFeatureSession,
  type ExtrudeSession,
  type ExtrudeSessionAdapters,
  type ExtrudeToolPreviewTone,
  type OpenExtrudeOptions,
} from '../../../features/extrude/src/useExtrudeSession';
import { clearRebuildFailureReport, reportRebuildFailure } from '../errors/errorsBus';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { AppRuntime } from '../runtime';
import { resolvePlaneNodeFrame } from '../sketchProjection';
import { cutDirectionIntoBody, defaultTargetMeshes, friendlyRebuildMessage } from './cutDirection';
import { resolveExtrudeDraftTargetBody } from './extrudeSketchOptions';
import { draftMatchesFeature, toolPreviewFeature } from './extrudeSessionPreview';
import { sketchRegions } from './ghostProfilePick';
import { resolveSelectedPartSketchId } from './partSketchInput';
import type { BodyMeshView, RebuildController } from './rebuildController';

export { draftMatchesFeature, pickOpenTargetSketch, toolPreviewFeature };
export type { ExtrudeSession, ExtrudeToolPreviewTone, OpenExtrudeOptions };

export type ExtrudeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly componentId: NodeId;
  readonly sketchId: NodeId | null;
  readonly visibleExtrudableSketchIds: readonly NodeId[];
  readonly hasExtrudeProfile: boolean;
  readonly hasBodyExcept: (featureId: NodeId | null) => boolean;
  readonly sketchHasProfile: (id: NodeId | null) => boolean;
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly kernelReady: boolean;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
};

function buildExtrudeAdapters(deps: ExtrudeSessionDeps): ExtrudeSessionAdapters {
  return {
    resolveTargetBody: (rawDraft, editingFeatureId) =>
      resolveExtrudeDraftTargetBody({
        doc: deps.runtime.store.getDocument(),
        features: deps.features,
        meshes: deps.meshes,
        draft: rawDraft,
        editingFeatureId,
      }),
    resolveIntoBodyCutDirection: (merged) => {
      if (merged.direction === 'symmetric') return null;
      const doc = deps.runtime.store.getDocument();
      const sketch = doc.nodes[merged.sketchId];
      if (sketch?.kind !== 'sketch') return null;
      const frame = resolvePlaneNodeFrame(doc, sketch.planeId);
      const targets = defaultTargetMeshes(deps.meshes, merged.targetBodyIds);
      return cutDirectionIntoBody(frame, targets);
    },
    ghostRegionIds: (sketchId) =>
      sketchRegions(deps.runtime.store.getDocument(), sketchId).map((r) => r.outer.id),
    resolveSelectedSketchId: () =>
      resolveSelectedPartSketchId({
        doc: deps.runtime.store.getDocument(),
        selectedSolids: deps.selectedSolids,
        pickedSketchIds: deps.runtime.pickState.getSnapshot().pickedSketchIds,
      }),
    friendlyFailureMessage: friendlyRebuildMessage,
    reportFailure: reportRebuildFailure,
    clearFailure: clearRebuildFailureReport,
  };
}

/** App compat host connecting `useExtrudeFeatureSession` onto `AppRuntime` ports. */
export function useExtrudeSession(deps: ExtrudeSessionDeps): ExtrudeSession {
  const host = useAppFeatureHost({
    runtime: deps.runtime,
    getSelectedSolids: () => deps.selectedSolids,
    setAppMode: (mode) => {
      if (mode === 'model') deps.setAppMode('model');
    },
    showToast: deps.showToast,
  });

  const adapters = useMemo(() => buildExtrudeAdapters(deps), [deps]);

  const session = useExtrudeFeatureSession(
    useMemo(
      () => ({
        host,
        features: deps.features,
        componentId: deps.componentId,
        sketchId: deps.sketchId,
        visibleExtrudableSketchIds: deps.visibleExtrudableSketchIds,
        hasExtrudeProfile: deps.hasExtrudeProfile,
        hasBodyExcept: deps.hasBodyExcept,
        sketchHasProfile: deps.sketchHasProfile,
        meshes: deps.meshes,
        selectedSolids: deps.selectedSolids,
        kernelReady: deps.kernelReady,
        adapters,
      }),
      [
        adapters,
        deps.componentId,
        deps.features,
        deps.hasBodyExcept,
        deps.hasExtrudeProfile,
        deps.kernelReady,
        deps.meshes,
        deps.selectedSolids,
        deps.sketchHasProfile,
        deps.sketchId,
        deps.visibleExtrudableSketchIds,
        host,
      ],
    ),
  );

  useRegisterFeatureSession(deps.runtime.featureHostRegistry, {
    id: 'extrude-session',
    featureId: 'extrude',
    modeId: 'part',
    lazy: false,
    isActive: () => session.draft !== null,
  });

  return session;
}
