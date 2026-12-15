import type { ReactNode } from 'react';
import { isFeatureEnabled, type NodeId } from '@3da/core';
import type { MotionDisplayProps } from './motion/useMotionDisplay';
import type {
  CamOverlaySpec,
  PrintabilityOverlayVisual,
  ToolPreviewSpec,
  WorldLineSeg,
  WorldPlanePreview,
  WorldPolyline,
  WorldScanCloud,
  WorldSolidMesh,
} from '@3da/render';
import type { OpenMenuKind } from '@3da/ui';
import { collectVisibleConstructionVisuals } from './construct/constructHelpers';
import type { useConstructSession } from './construct/useConstructSession';
import {
  findSolidForOutlinerBody,
  findSolidsForOutlinerRow,
} from './outliner/outlinerSelectionSync';
import { parseBoolGroupRowId, resolveBooleanCombos } from '../../features/3d-view/src/outliner';
import { sketchSelectionRef } from './model/partSketchInput';
import type { ModelWorkspace } from './model/useModelWorkspace';
import type { MoveSession } from './move/useMoveSession';
import type { useOutliner } from './outliner/useOutliner';
import type { useArraySession } from './array/useArraySession';
import type { AppRuntime } from './runtime';
import type { useSketchOnFace } from './sketch-on-face/useSketchOnFace';
import type { useRuntimeSubscriptions, useToastNotifier } from './sketchControllerHelpers';
import type { railCallbacksFor } from './align/alignChrome';
import { faceRailArgs } from './sketchControllerWiring';
import { applyLookAtOutlinerSelection, createSketchOnPlaneNode } from './sketchViewCubeHandlers';
import { useRailAndViewChrome } from './useRailAndViewChrome';

function constructChromeProps(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  modelUi: ModelWorkspace,
  outliner: ReturnType<typeof useOutliner>,
  setOpenMenu: (fn: OpenMenuKind | ((c: OpenMenuKind) => OpenMenuKind)) => void,
  construct?: ReturnType<typeof useConstructSession>,
) {
  return {
    onCreateSketchOnPlaneNode: (planeId: NodeId) => {
      createSketchOnPlaneNode(runtime, planeId);
      setOpenMenu('none');
    },
    onOpenAddPlane: construct
      ? () => {
          setOpenMenu('none');
          construct.openAddPlane();
        }
      : undefined,
    constructOpen: construct?.open,
    constructPreviewPlanes: construct?.previewPlanes,
    constructVisuals: collectVisibleConstructionVisuals(
      rt.doc,
      modelUi.lastRebuild ?? null,
      outliner.selectedConstructIds,
      outliner.ghostOutlineConstructIds,
    ),
  };
}

type RailChromeDeps = {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly showToast: ReturnType<typeof useToastNotifier>['showToast'];
  readonly ui: {
    readonly openMenu: OpenMenuKind;
    readonly setOpenMenu: (fn: OpenMenuKind | ((c: OpenMenuKind) => OpenMenuKind)) => void;
    readonly setButtonHint: (hint: string | null) => void;
  };
  readonly modelUi: ModelWorkspace;
  readonly outliner: ReturnType<typeof useOutliner>;
  readonly uiMode: 'sketch' | 'part' | 'cam' | 'scan' | 'mesh';
  readonly solidsOverride?: readonly WorldSolidMesh[] | undefined;
  readonly toolPreviewOverride?: ToolPreviewSpec | null | undefined;
  readonly camOverlay?: CamOverlaySpec | null | undefined;
  readonly printabilityOverlay?: PrintabilityOverlayVisual | null | undefined;
  readonly scanClouds?: readonly WorldScanCloud[] | undefined;
  readonly motionDisplay?: MotionDisplayProps | undefined;
  readonly sketchOnFace: ReturnType<typeof useSketchOnFace>;
  readonly movePreview: MoveSession['preview'];
  readonly sketchMoveGizmo?: MoveSession['sketchGizmo'] | undefined;
  readonly construct?: ReturnType<typeof useConstructSession> | undefined;
  readonly splitPreviewPlanes?: readonly WorldPlanePreview[] | undefined;
  readonly showLockedViewGrid?: boolean | undefined;
  readonly sketch3dPreview?:
    | { readonly lines: readonly WorldLineSeg[]; readonly polylines: readonly WorldPolyline[] }
    | null
    | undefined;
  readonly sketch3dHudChrome?: ReactNode | undefined;
  readonly onChoose3DSketch?: (() => void) | undefined;
};

function buildWorldChromeArgs(
  deps: RailChromeDeps,
  railCallbacks: ReturnType<typeof railCallbacksFor>,
) {
  const { runtime, rt, ui, modelUi, outliner, uiMode } = deps;
  const activeFeatureSketchIds = [modelUi.draft?.sketchId, modelUi.revolveDraft?.sketchId].filter(
    (id): id is string => Boolean(id),
  );
  const extra = constructChromeProps(
    runtime,
    rt,
    modelUi,
    outliner,
    ui.setOpenMenu,
    deps.construct,
  );
  return {
    runtime,
    rt,
    openMenu: ui.openMenu,
    setOpenMenu: ui.setOpenMenu,
    uiMode,
    railCallbacks,
    ...faceRailArgs(deps.sketchOnFace),
    ...extra,
    onChoose3DSketch: deps.onChoose3DSketch,
    sketch3dPreview: deps.sketch3dPreview,
    sketch3dHudChrome: deps.sketch3dHudChrome,
    showToast: deps.showToast,
    solids: deps.solidsOverride ?? modelUi.solids,
    allSolids: modelUi.allSolids,
    ghostOutlines: outliner.ghostOutlineSolids,
    ghostOutlineSketchIds: outliner.ghostOutlineSketchIds,
    toolPreview:
      deps.toolPreviewOverride !== undefined ? deps.toolPreviewOverride : modelUi.toolPreview,
    movePreview: deps.movePreview,
    splitPreviewPlanes: deps.splitPreviewPlanes,
    selectedSolids: modelUi.selectedSolids,
    hoveredSolids: modelUi.hoveredSolids,
    selectMode: modelUi.selectMode,
    xray: modelUi.xray || modelUi.editingXray,
    showGrid: rt.snapSettings.showGrid,
    moveGizmo:
      modelUi.moveGizmo.renderState ??
      (deps.sketchMoveGizmo?.open ? deps.sketchMoveGizmo.renderState : null),
    extrudeOpen: modelUi.extrudeOpen || modelUi.revolveOpen || modelUi.holeOpen,
    booleanOpen: modelUi.booleanSession.open || modelUi.fillet.draft !== null,
    outlinerSelectedNodeId: outliner.selectedNodeId,
    outlinerSelectedNodeIds: outliner.selectedNodeIds,
    activeFeatureSketchIds,
    camOverlay: deps.camOverlay,
    printabilityOverlay: deps.printabilityOverlay,
    scanClouds: deps.scanClouds,
    motionDisplay: deps.motionDisplay,
    onButtonHint: ui.setButtonHint,
  };
}

export function useRailChromeFor(
  deps: RailChromeDeps,
  railCallbacks: ReturnType<typeof railCallbacksFor>,
) {
  return useRailAndViewChrome(buildWorldChromeArgs(deps, railCallbacks));
}

function pickBooleanRowInDoc(
  doc: ReturnType<typeof useRuntimeSubscriptions>['doc'],
  modelUi: ModelWorkspace,
  rowId: NodeId,
): boolean {
  const boolFeatId = parseBoolGroupRowId(rowId);
  if (boolFeatId !== null) {
    for (const node of Object.values(doc.nodes)) {
      if (node.kind !== 'component') continue;
      const combo = resolveBooleanCombos(doc, node.id).find((c) => c.featureId === boolFeatId);
      if (combo) {
        modelUi.booleanSession.pickBody(combo.targetFeatureId);
        return true;
      }
    }
  }
  return false;
}

function buildOutlinerPickCallbacks(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  modelUi: ModelWorkspace,
) {
  return {
    onPickToolRow: (rowId: NodeId) => {
      if (!modelUi.booleanSession.open) return false;
      if (pickBooleanRowInDoc(rt.doc, modelUi, rowId)) return true;
      const node = rt.doc.nodes[rowId];
      if (node?.kind === 'body' && node.sourceFeatureId) {
        modelUi.booleanSession.pickBody(node.sourceFeatureId);
        return true;
      }
      return false;
    },
    onViewportSelectBody: (bodyId: NodeId) => {
      const node = rt.doc.nodes[bodyId];
      if (node?.kind !== 'body') return false;
      if (modelUi.booleanSession.open && node.sourceFeatureId) {
        modelUi.booleanSession.pickBody(node.sourceFeatureId);
        return true;
      }
      const solid = findSolidForOutlinerBody(rt.doc, modelUi.solids, bodyId);
      if (!solid) return false;
      modelUi.setSelectedSolids(() => [{ kind: 'body', handleId: solid.handleId }]);
      runtime.pickState.clearPicked();
      return true;
    },
    onViewportSelectRow: (rowId: NodeId) => {
      if (modelUi.booleanSession.open && pickBooleanRowInDoc(rt.doc, modelUi, rowId)) return true;
      const solids = findSolidsForOutlinerRow(rt.doc, modelUi.solids, rowId);
      if (solids.length === 0) return false;
      modelUi.setSelectedSolids(() => solids.map((s) => ({ kind: 'body', handleId: s.handleId })));
      runtime.pickState.clearPicked();
      return true;
    },
    onClearViewportSelection: () => {
      if (modelUi.booleanSession.open || modelUi.hole.open || modelUi.extrudeOpen) return;
      if (modelUi.selectedSolids.length > 0) modelUi.setSelectedSolids(() => []);
      runtime.pickState.clearPicked();
    },
  };
}

export function outlinerWorkspaceCallbacks(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  modelUi: ModelWorkspace,
  construct: ReturnType<typeof useConstructSession>,
  showToast: ReturnType<typeof useToastNotifier>['showToast'],
  onChangeSketchPlane?: (sketchId: NodeId) => void,
  onEditFeature?: (featureId: NodeId) => void,
) {
  return {
    viewportSolids: modelUi.solids,
    allSolids: modelUi.allSolids,
    selectedSolids: modelUi.selectedSolids,
    sketchEntityIds: rt.sketchSelection.entityIds,
    viewportClearSeq: modelUi.viewportClearSeq,
    multiSelect: modelUi.multi,
    onSetSelectedSolids: modelUi.setSelectedSolids,
    ...buildOutlinerPickCallbacks(runtime, rt, modelUi),
    onLookAtOutliner: (args: {
      readonly targetSolids: readonly WorldSolidMesh[];
      readonly nodeIds: readonly NodeId[];
      readonly fallbackLabel?: string | undefined;
    }) => {
      const target = applyLookAtOutlinerSelection(runtime, { solids: modelUi.allSolids, ...args });
      showToast(`Looking at ${target.label}`);
    },
    onOpenAddPlane: construct.openAddPlane,
    onOpenAddAxis: construct.openAddAxis,
    onOpenAddPoint: construct.openAddPoint,
    onChangeSketchPlane,
    onEditFeature,
    onEditConstructNode: (id: NodeId) => {
      construct.openEditNode(id);
    },
    onSelectNodeOverride: (id: NodeId) => modelUi.hole.pickOutlinerReference(id),
    onSketchPick: (sketchId: NodeId) => {
      if (!isFeatureEnabled('partSketchInputs') || rt.doc.activeSketchId !== null) return false;
      modelUi.setSelectedSolids(() => [sketchSelectionRef(sketchId)]);
      runtime.pickState.pickSketch(sketchId, 'replace');
      return true;
    },
    showToast,
  };
}

export function arrayDepsFor(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly ws: {
    readonly uiMode: 'sketch' | 'part';
    readonly pattern: { readonly openPattern: () => void; readonly open: boolean };
  };
  readonly showToast: ReturnType<typeof useToastNotifier>['showToast'];
}): Parameters<typeof useArraySession>[0] {
  return {
    runtime: deps.runtime,
    doc: deps.rt.doc,
    camera: deps.rt.camera,
    viewport: deps.rt.viewport,
    uiMode: deps.ws.uiMode,
    showToast: deps.showToast,
    openPartArray: deps.ws.pattern.openPattern,
    partArrayOpen: deps.ws.pattern.open,
  };
}
