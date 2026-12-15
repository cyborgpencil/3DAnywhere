import { useMemo } from 'react';
import type { ProjectDocument } from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import type { AddPlaneDraft } from '../../../features/add-plane/src/index';
import {
  useConstructSession as useFeatureConstructSession,
  type ConstructSessionBridge,
} from '../../../features/construct/src/useConstructSession';
import {
  evaluateSelectedFaceForSketch,
  type BuiltFaceResults,
  type SelectedFaceEvaluation,
} from '../../../features/sketch-on-face/src/index';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import {
  axisSourceFromDraft,
  draftFromAxisNode,
  draftFromPlaneNode,
  draftFromPointNode,
  isEditableConstructNode,
  pointSourceFromDraft,
} from './constructEditHelpers';
import {
  buildCircleCenterOptions,
  buildSketchLineOptions,
  nextConstructNodeName,
  resolveAddAxisDraft,
  resolveAddPlaneDraft,
  resolveAddPointDraft,
} from './constructHelpers';
import { loadConstructFeature } from './constructLoader';
import { ConstructPanelsChrome, type ActiveConstructKind } from './ConstructPanelsChrome';

export type { ActiveConstructKind };

type PlaneRes = ReturnType<typeof resolveAddPlaneDraft>;
type AxisRes = ReturnType<typeof resolveAddAxisDraft>;
type PointRes = ReturnType<typeof resolveAddPointDraft>;
type PreviewPlane = PlaneRes['previews'][number];

function useConstructBridge(deps: {
  readonly doc: ProjectDocument;
  readonly built: BuiltFaceResults | null;
  readonly solids: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
}) {
  const { doc, built, solids, selectedSolids } = deps;
  return useMemo<
    ConstructSessionBridge<
      AddPlaneDraft,
      SelectedFaceEvaluation | null,
      PlaneRes,
      AxisRes,
      PointRes,
      PreviewPlane
    >
  >(
    () => ({
      preloadFeature: () => {
        void loadConstructFeature().catch(() => undefined);
      },
      evaluateSelectedFace: () => {
        const hit = selectedSolids.find((s) => s.kind === 'face');
        return hit
          ? evaluateSelectedFaceForSketch({ doc, built, solids, selectedSolids: [hit] })
          : null;
      },
      nextNodeName: nextConstructNodeName,
      buildSketchLineIds: (d) => buildSketchLineOptions(d).map((o) => o.id),
      buildCircleCenterIds: (d) => buildCircleCenterOptions(d).map((o) => o.id),
      resolvePlaneDraft: (d, draft, faceEval) => resolveAddPlaneDraft(d, draft, faceEval, built),
      resolveAxisDraft: (d, draft) => resolveAddAxisDraft(d, draft, built),
      resolvePointDraft: (d, draft) => resolveAddPointDraft(d, draft, built),
      isEditableNode: isEditableConstructNode,
      draftFromPlaneNode,
      draftFromAxisNode,
      draftFromPointNode,
      axisSourceFromDraft,
      pointSourceFromDraft,
    }),
    [built, doc, selectedSolids, solids],
  );
}

/** App wrapper hosting the feature-owned Construct (Plane/Axis/Point) session. */
export function useConstructSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly built: BuiltFaceResults | null;
  readonly solids: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { runtime, doc, built, solids, selectedSolids, showToast } = deps;
  const host = useAppFeatureHost({ runtime, showToast });
  const bridge = useConstructBridge({ doc, built, solids, selectedSolids });
  const core = useFeatureConstructSession({ host, doc, bridge });

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'construct-session',
    featureId: 'construct',
    modeId: 'part',
    lazy: false,
    isActive: () => core.open,
  });

  const editingName = core.editingNodeId
    ? (doc.nodes[core.editingNodeId]?.name ?? core.editingNodeId)
    : null;

  return {
    open: core.open,
    editingNodeId: core.editingNodeId,
    activeKind: core.activeKind,
    previewPlanes: core.previewPlanes,
    panelChrome: (
      <ConstructPanelsChrome
        doc={doc}
        active={core.activeKind}
        editingName={editingName}
        faceEval={core.faceEval}
        planeDraft={core.planeDraft}
        planeError={core.planeRes?.errorMessage ?? null}
        axisDraft={core.axisDraft}
        axisError={core.axisRes?.errorMessage ?? null}
        pointDraft={core.pointDraft}
        pointError={core.pointRes?.errorMessage ?? null}
        setPlaneDraft={core.setPlaneDraft}
        setAxisDraft={core.setAxisDraft}
        setPointDraft={core.setPointDraft}
        onApplyPlane={core.onApplyPlane}
        onApplyAxis={core.onApplyAxis}
        onApplyPoint={core.onApplyPoint}
        onCancel={core.cancel}
      />
    ),
    openAddPlane: core.openAddPlane,
    openAddAxis: core.openAddAxis,
    openAddPoint: core.openAddPoint,
    openEditNode: core.openEditNode,
    cancel: core.cancel,
  };
}
