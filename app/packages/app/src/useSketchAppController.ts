import { useEffect, useRef, type ReactNode } from 'react';
import { type MotionProjectData, type NodeId, type Tool } from '@3da/core';
import type { SketchScreenProps } from '@3da/ui';
import { useCamAndMaterialsController } from './cam/useCamAndMaterialsController';
import { wrapMachineExportWithSvgMode } from './svgMode/useSvgModeSession';
import { buildControllerRailChromeInputs } from './meshMode/meshScreenAdapter';
import { useDeviceUiSettings } from './deviceUiSettings';
import { composeModelScreenProps } from './model/composeModelScreen';
import { useSelectOtherFor, type SelectOtherWiring } from './selectOther/useSelectOther';
import {
  commandSearchFor,
  moveEntityPreviewFor,
  numericKeysForTool,
  useRailChromeFor,
  useViewportModelFor,
} from './sketchControllerWiring';
import { outlinerWorkspaceCallbacks } from './useRailChromeFor';
import { createExtrudeShortcutRunner } from './split/splitControllerHelpers';
import { useSplitAndPatternFor } from './pattern/patternControllerHelpers';
import { useModelWorkspace } from './model/useModelWorkspace';
import { useFeaturePopupAndDelete } from './model/useFeaturePopupAndDelete';
import { useWithEditContextScreenProps } from './model/useEditContextState';
import { railCallbacksFor, withAlignLayer, withAlignModelUi } from './align/alignChrome';
import { withMeasureLayer, withPartMeasureModelUi } from './measure/measureChrome';
import { withImageModelUi, withProjectImagesScreenProps } from './images/useProjectImageSessions';
import { withArtworkScreenProps } from './machine/artworkSessions';
import { useOutliner } from './outliner/useOutliner';
import { useConstructSession } from './construct/useConstructSession';
import { useParamAddonSession } from './paramAddon/useParamAddonSession';
import { useWithSolidTools, type SolidToolsSession } from './solid-tools/useSolidToolsSession';
import type { AppRuntime } from './runtime';
import {
  useIdleMergeToast,
  useRuntimeSubscriptions,
  useToastNotifier,
} from './sketchControllerHelpers';
import {
  buildControllerExtraFlags,
  useControllerActionRefs,
  useSketchOnFaceFor,
  useSubToolWorkspaces,
} from './sketchSubToolWorkspaces';
import {
  assembleBaseScreenForController,
  type BaseScreenPropsDeps,
} from './useSketchAppControllerBase';
import { useWiredSketch3DSession } from './sketch3d/useSketch3DSession';
import { useSendSketchSession } from './sendSketch/useSendSketchSession';
import { useGlobalUndoCoordinator } from './globalUndoCoordinator';
import { useStep2Controller } from './useStep2Controller';
import {
  bindSketchControllerRefs,
  buildControllerRefCallbacks,
  finalizeControllerScreen,
  useUiOverlayWiring,
  useWithArrayAndTextEmbossScreen,
} from './useSketchAppControllerHelpers';
import { useWorkspacePersistence } from './workspaceState/useWorkspacePersistence';

type WsWithSolids = ReturnType<typeof useControllerWorkspaces> & {
  readonly solidTools: SolidToolsSession;
};

type ControllerBaseDeps = BaseScreenPropsDeps<WsWithSolids>;

function useBaseScreenProps(deps: ControllerBaseDeps) {
  const { runtime, rt, ui, ws } = deps;
  const { step2, modelUi, outliner, uiMode, move, artwork, machineExport } = ws;
  const hideMoveHandles =
    artwork.anyOpen || machineExport.open || ws.projectImages.anyOpen || ws.trace.open;
  const vm = useViewportModelFor(
    runtime,
    rt,
    step2,
    ui,
    uiMode,
    modelUi,
    move.pickedIds,
    deps.sketchOnFace.referenceBroken,
    machineExport.open,
    hideMoveHandles,
    moveEntityPreviewFor(rt.doc.activeSketchId, move),
    rt.snapSettings.showGrid,
    outliner.selectedImageIds,
  );
  const railCallbacks = railCallbacksFor(
    runtime,
    ui,
    step2,
    modelUi,
    move,
    uiMode,
    deps.clearToast,
  );
  const chrome = useRailChromeFor(
    {
      runtime,
      rt,
      showToast: deps.showToast,
      ui,
      modelUi,
      outliner,
      ...buildControllerRailChromeInputs({
        uiMode,
        cam: deps.cam,
        scanMode: deps.scanMode,
        meshMode: deps.meshMode,
        motionMode: deps.motionMode,
        renderMode: deps.renderMode,
        electronicsMode: deps.electronicsMode,
        solids: modelUi.solids,
      }),
      printabilityOverlay: ws.files.printabilityOverlay,
      sketchOnFace: deps.sketchOnFace,
      movePreview: move.preview,
      splitPreviewPlanes: ws.split.previewPlanes,
      sketchMoveGizmo: move.sketchGizmo,
      construct: ws.construct,
      showLockedViewGrid: deps.deviceUi.showLockedViewGrid,
      sketch3dPreview: deps.sketch3d.previewLinework,
      sketch3dHudChrome: deps.sketch3d.hudChrome,
      onChoose3DSketch: () => {
        ui.setOpenMenu('none');
        ws.modelUi.setAppMode('sketch');
        deps.sketch3d.start3DSketch();
      },
    },
    railCallbacks,
  );
  const measuredChrome = withAlignLayer(
    withMeasureLayer(chrome, runtime, rt, ui.aux.measureView, ui.partMeasure, modelUi.solids),
    rt,
    ui.partAlign,
    { guide: ui.sketchAlign.guide, panel: ui.sketchAlign.panel },
  );
  return assembleBaseScreenForController(deps, vm, railCallbacks, measuredChrome);
}

function composeScreenModelProps(
  deps: Omit<Parameters<typeof useBaseScreenProps>[0], 'selectOther'>,
  assembled: ReturnType<typeof useBaseScreenProps>,
  selectOther: SelectOtherWiring,
) {
  const { rt, ui, ws, sketchOnFace } = deps;
  return composeModelScreenProps(
    {
      ...assembled,
      hint: sketchOnFace.changePlaneHint ?? sketchOnFace.autoPlaneHint ?? assembled.hint,
      commandSearch: commandSearchFor(ui, {
        desktop: rt.viewport.width >= 1000,
        hasSketch: rt.doc.activeSketchId !== null,
        solidCount: ws.modelUi.solids.length,
        canBridge: ws.modelUi.bridge.canOpen,
      }),
    },
    withAlignModelUi(
      withImageModelUi(
        withPartMeasureModelUi(ws.modelUi, ui.partMeasure, ui.aux.measurePointTap),
        ws.projectImages,
      ),
      ui.partAlign,
    ),
    ui.pad,
    ui.setOpenMenu,
    ws.outliner,
    ws.files,
    ws.move,
    ws.split,
    sketchOnFace.faceChrome,
    sketchOnFace.facePlaneError,
    wrapMachineExportWithSvgMode(ws.machineExport, deps.svgMode),
    selectOther,
    ws.pattern,
    buildControllerExtraFlags({
      ...deps,
      onCreate3DSketch: () => {
        deps.sketch3d.start3DSketch();
      },
      onOpenNewSketch: () => {
        ui.setOpenMenu('new-sketch');
      },
      onOpenSendSketch: deps.sendSketch.openSendSketch,
      sendSketchChrome: deps.sendSketch.panelChrome,
    }),
    ws.solidTools,
  );
}

function useControllerScreenProps(
  deps: Omit<Parameters<typeof useBaseScreenProps>[0], 'selectOther'>,
) {
  const { rt, ui, ws } = deps;
  const selectOther = useSelectOtherFor(deps.runtime, rt, ws, deps.showToast);
  const baseScreen = useWithArrayAndTextEmbossScreen(
    deps,
    withProjectImagesScreenProps(
      withArtworkScreenProps(
        composeScreenModelProps(deps, useBaseScreenProps({ ...deps, selectOther }), selectOther),
        ws.artwork,
        ui.pad,
      ),
      ws.projectImages,
      ui.pad,
      rt.lastInputDevice === 'mouse',
    ),
  );
  const screenWithContext = useWithEditContextScreenProps(
    deps.runtime,
    ws.modelUi.timeline.features,
    ws.modelUi.timeline.rollback,
    baseScreen,
  );
  const activeTimeline = screenWithContext.timeline ?? ws.modelUi.timeline;
  const featurePopupCtrl = useFeaturePopupAndDelete({
    runtime: deps.runtime,
    doc: rt.doc,
    timeline: activeTimeline,
    solids: ws.modelUi.solids,
    setSelectedSolids: ws.modelUi.setSelectedSolids,
    showToast: deps.showToast,
    openParamPanel: ws.paramAddon.openPanel,
    onClearSelectedFeature: ws.modelUi.onClearSelectedFeature,
    cancelTargets: ws,
  });
  if (deps.deleteSelectedFeatureRef) {
    deps.deleteSelectedFeatureRef.current = featurePopupCtrl.deleteSelectedFeature;
  }
  if (deps.editFeatureRef) {
    deps.editFeatureRef.current = (featureId) => {
      ui.setOpenMenu('none');
      activeTimeline.onEdit(featureId);
    };
  }
  const timelineWithPopup = {
    ...activeTimeline,
    onOpenFeatureMenu: featurePopupCtrl.openFeatureMenu,
    onDelete: featurePopupCtrl.requestDeleteFeature,
  };
  const screenWithTimelinePopup = { ...screenWithContext, timeline: timelineWithPopup };
  return finalizeControllerScreen(
    deps,
    screenWithTimelinePopup,
    timelineWithPopup,
    featurePopupCtrl,
    selectOther,
  );
}

function useOutlinerAndSplitWorkspaces(args: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly modelUi: ReturnType<typeof useModelWorkspace>;
  readonly construct: ReturnType<typeof useConstructSession>;
  readonly showToast: ReturnType<typeof useToastNotifier>['showToast'];
  readonly onEditSketch: (sketchId: NodeId) => void;
  readonly onChangeSketchPlane?: ((sketchId: NodeId) => void) | undefined;
  readonly onEditFeature?: ((featureId: NodeId) => void) | undefined;
}) {
  const {
    runtime,
    rt,
    modelUi,
    construct,
    showToast,
    onEditSketch,
    onChangeSketchPlane,
    onEditFeature,
  } = args;
  const outlinerCallbacks = outlinerWorkspaceCallbacks(
    runtime,
    rt,
    modelUi,
    construct,
    showToast,
    onChangeSketchPlane,
    onEditFeature,
  );
  const outliner = useOutliner(
    runtime,
    (id: NodeId) => {
      modelUi.booleanSession.pickBody(id);
    },
    onEditSketch,
    outlinerCallbacks,
  );
  const cancelMoveRef = useRef<() => boolean>(() => false);
  const { split, pattern, uiMode } = useSplitAndPatternFor(
    runtime,
    rt.doc,
    modelUi,
    outliner,
    showToast,
    cancelMoveRef,
    rt.camera,
    rt.viewport,
  );
  useEffect(() => {
    runtime.modeView.setMode(uiMode);
  }, [runtime, uiMode]);
  return { outliner, cancelMoveRef, split, pattern, uiMode };
}

export function useControllerWorkspaces(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  activeTool: Tool | null,
  showToast: ReturnType<typeof useToastNotifier>['showToast'],
  clearToast: ReturnType<typeof useToastNotifier>['clearToast'],
  onEditSketch: (sketchId: NodeId) => void,
  onStartBoxPreview?: (motion: MotionProjectData, title: string) => Promise<void> | void,
  onChangeSketchPlane?: (sketchId: NodeId) => void,
  onEditFeature?: (featureId: NodeId) => void,
) {
  const step2 = useStep2Controller({
    runtime,
    doc: rt.doc,
    activeToolId: rt.toolSnapshot.activeToolId,
    showToast,
  });
  const modelUi = useModelWorkspace(runtime, showToast);
  const construct = useConstructSession({
    runtime,
    doc: rt.doc,
    built: modelUi.lastRebuild ?? null,
    solids: modelUi.builtMeshes ?? [],
    selectedSolids: modelUi.selectedSolids,
    showToast,
  });
  const paramAddon = useParamAddonSession({
    runtime,
    doc: rt.doc,
    camera: rt.camera,
    viewport: rt.viewport,
    showToast,
    onStartBoxPreview,
  });
  const { outliner, cancelMoveRef, split, pattern, uiMode } = useOutlinerAndSplitWorkspaces({
    runtime,
    rt,
    modelUi,
    construct,
    showToast,
    onEditSketch,
    onChangeSketchPlane,
    onEditFeature,
  });
  const subs = useSubToolWorkspaces({
    runtime,
    rt,
    modelUi,
    outliner,
    split,
    pattern,
    uiMode,
    showToast,
    clearToast,
    cancelMoveRef,
  });
  return {
    step2,
    modelUi,
    construct,
    paramAddon,
    outliner,
    split,
    pattern,
    uiMode,
    ...subs,
    numericFieldKeys: numericKeysForTool(activeTool),
  };
}

function useWiredControllerModes(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  ws: WsWithSolids,
  ui: ReturnType<typeof useUiOverlayWiring>,
  refs: ReturnType<typeof useControllerActionRefs>,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  clearToast: () => void,
) {
  refs.extrudeShortcutRef.current = createExtrudeShortcutRunner(
    runtime,
    ws.modelUi,
    ui,
    ws.split.cancelSplit,
    ws.pattern.cancelPattern,
  );
  const sketchOnFace = useSketchOnFaceFor(
    runtime,
    rt,
    ws.uiMode,
    ws.modelUi,
    ws.move,
    ui,
    showToast,
    () => {
      refs.start3DSketchRef.current();
    },
  );
  const sketch3d = useWiredSketch3DSession({
    runtime,
    rt,
    uiMode: ws.uiMode,
    openMenu: ui.openMenu,
    setOpenMenu: ui.setOpenMenu,
    setAppMode: ws.modelUi.setAppMode,
    onOpenPadField: ui.pad.openField,
    start3DSketchRef: refs.start3DSketchRef,
    padBridgeRef: refs.sketch3dPadBridgeRef,
    showToast,
  });
  const modes = useCamAndMaterialsController({
    runtime,
    doc: rt.doc,
    camera: rt.camera,
    viewport: rt.viewport,
    ws,
    ui,
    showToast,
  });
  bindSketchControllerRefs(refs, sketchOnFace, modes, ui);
  const globalUndo = useGlobalUndoCoordinator({
    runtime,
    ui,
    ws,
    cam: modes.cam,
    materials: modes.materials,
    meshMode: modes.meshMode,
    svgMode: modes.svgMode,
    scanMode: modes.scanMode,
    motionMode: modes.motionMode,
    measureMode: modes.measureMode,
    electronicsMode: modes.electronicsMode,
    showToast,
    clearToast,
  });
  const sendSketch = useSendSketchSession({
    runtime,
    doc: rt.doc,
    selectedCount: rt.sketchSelection.entityIds.length,
    showToast,
  });
  refs.sendSketchRef.current = sendSketch.openSendSketch;
  refs.globalUndoRef.current = globalUndo.performGlobalUndo;
  refs.globalRedoRef.current = globalUndo.performGlobalRedo;
  return { sketchOnFace, sketch3d, sendSketch, ...modes };
}

export function useSketchAppController(
  runtime: AppRuntime,
): Omit<
  SketchScreenProps,
  'canvasRef' | 'updatePrompt' | 'recoveryPrompt' | 'storageFullBanner' | 'extraChildren'
> & { readonly viewChrome: ReactNode } {
  const rt = useRuntimeSubscriptions(runtime);
  const { toast, showToast, clearToast } = useToastNotifier();
  useIdleMergeToast(rt.idleNode.lastOutcome, showToast);
  const activeTool = runtime.toolManager.getActiveTool();
  const refs = useControllerActionRefs();
  const editFeatureRef = useRef<(featureId: NodeId) => void>(() => undefined);
  const baseWs = useControllerWorkspaces(
    runtime,
    rt,
    activeTool,
    showToast,
    clearToast,
    (id) => {
      refs.editSketchRef.current(id);
    },
    (motion, title) => refs.animateBoxRef.current(motion, title),
    (sketchId) => {
      refs.changePlaneOutlinerRef.current(sketchId);
    },
    (featureId) => {
      editFeatureRef.current(featureId);
    },
  );
  const ws = useWithSolidTools(runtime, rt.doc, baseWs, showToast);
  refs.globalUndoRef.current = runtime.toolManager.stepBack;
  refs.globalRedoRef.current = runtime.toolManager.stepForward;
  const ui = useUiOverlayWiring({
    runtime,
    rt,
    activeTool,
    ...ws,
    showToast,
    clearToast,
    onExportProject: ws.files.fileMenu.onExportProject,
    ...buildControllerRefCallbacks(refs),
  });
  const wired = useWiredControllerModes(runtime, rt, ws, ui, refs, showToast, clearToast);
  const deviceUi = useDeviceUiSettings(runtime);
  useWorkspacePersistence(runtime, rt, ws, ui, showToast);
  return useControllerScreenProps({
    runtime,
    rt,
    toast,
    showToast,
    clearToast,
    activeTool,
    ui,
    ws,
    deviceUi,
    ...wired,
    deleteSelectedFeatureRef: refs.deleteSelectedFeatureRef,
    editFeatureRef,
  });
}
