import { useEffect, useRef, type ReactNode } from 'react';
import { type MotionProjectData, type NodeId, type Tool } from '@3da/core';
import type { SketchScreenProps } from '@3da/ui';
import { useCamAndMaterialsController } from './cam/useCamAndMaterialsController';
import { type CamSession } from './cam/useCamSession';
import { type MaterialsSession } from './materials/useMaterialsSession';
import { wrapMachineExportWithSvgMode, type SvgModeSession } from './svgMode/useSvgModeSession';
import type { MotionModeSession } from './motion/useMotionModeSession';
import { type ScanModeSession } from './scanMode/useScanModeSession';
import { type MeshModeSession } from './meshMode/useMeshModeSession';
import { buildControllerRailChromeInputs } from './meshMode/meshScreenAdapter';
import { useDeviceUiSettings } from './deviceUiSettings';
import { composeModelScreenProps } from './model/composeModelScreen';
import { useSelectOtherFor, type SelectOtherWiring } from './selectOther/useSelectOther';
import {
  commandSearchFor,
  desktopAssembleFields,
  deviceUiFields,
  moveEntityPreviewFor,
  numericKeysForTool,
  useRailChromeFor,
  useViewportModelFor,
  visibleToolLabelFor,
} from './sketchControllerWiring';
import { arrayDepsFor, outlinerWorkspaceCallbacks } from './useRailChromeFor';
import { createExtrudeShortcutRunner } from './split/splitControllerHelpers';
import { useSplitAndPatternFor } from './pattern/patternControllerHelpers';
import { useModelWorkspace } from './model/useModelWorkspace';
import { useFeaturePopupAndDelete } from './model/useFeaturePopupAndDelete';
import { useWithEditContextScreenProps } from './model/useEditContextState';
import { railCallbacksFor, withAlignLayer, withAlignModelUi } from './align/alignChrome';
import { withMeasureLayer, withPartMeasureModelUi } from './measure/measureChrome';
import { buildSketchLayersProps } from './sketch/useSketchLayers';
import { withImageModelUi, withProjectImagesScreenProps } from './images/useProjectImageSessions';
import { withArtworkScreenProps } from './machine/artworkSessions';
import { useOutliner } from './outliner/useOutliner';
import { useConstructSession } from './construct/useConstructSession';
import { useParamAddonSession } from './paramAddon/useParamAddonSession';
import { useWithSolidTools, type SolidToolsSession } from './solid-tools/useSolidToolsSession';
import type { AppRuntime } from './runtime';
import {
  buildBottomTabItems,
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
import { assembleSketchScreenProps } from './sketchScreenAssembler';
import { useArraySession, withArrayScreenProps } from './array/useArraySession';
import { buildRailToolGroups } from './sketchViewModel';
import { useGlobalUndoCoordinator } from './globalUndoCoordinator';
import { useStep2Controller } from './useStep2Controller';
import { finalizeControllerScreen, useUiOverlayWiring } from './useSketchAppControllerHelpers';
import { useWorkspacePersistence } from './workspaceState/useWorkspacePersistence';

type WsWithSolids = ReturnType<typeof useControllerWorkspaces> & {
  readonly solidTools: SolidToolsSession;
};

type BaseScreenPropsDeps = {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly toast: ReturnType<typeof useToastNotifier>['toast'];
  readonly showToast: ReturnType<typeof useToastNotifier>['showToast'];
  readonly clearToast: ReturnType<typeof useToastNotifier>['clearToast'];
  readonly activeTool: Tool | null;
  readonly ui: ReturnType<typeof useUiOverlayWiring>;
  readonly ws: WsWithSolids;
  readonly deviceUi: ReturnType<typeof useDeviceUiSettings>;
  readonly modeHandlers: ReturnType<typeof useCamAndMaterialsController>['modeHandlers'];
  readonly sketchOnFace: ReturnType<typeof useSketchOnFaceFor>;
  readonly deleteSelectedFeatureRef?: { current: () => boolean } | undefined;
  readonly selectOther: SelectOtherWiring;
  readonly cam: CamSession;
  readonly materials: MaterialsSession;
  readonly meshMode: MeshModeSession;
  readonly svgMode: SvgModeSession;
  readonly scanMode: ScanModeSession;
  readonly motionMode: MotionModeSession;
};

function assembleBaseScreenForController(
  deps: BaseScreenPropsDeps,
  vm: ReturnType<typeof useViewportModelFor>,
  railCallbacks: ReturnType<typeof railCallbacksFor>,
  measuredChrome: ReturnType<typeof useRailChromeFor>,
) {
  const { runtime, rt, activeTool, ui, ws } = deps;
  const { step2, modelUi, outliner, uiMode } = ws;
  return assembleSketchScreenProps({
    runtime,
    rt,
    toast: deps.toast,
    clearToast: deps.clearToast,
    outlinerSelectedSketchId: outliner.selectedSketchId,
    activeTool,
    numericFieldKeys: ws.numericFieldKeys,
    step2,
    ui,
    vm,
    visibleToolLabel: visibleToolLabelFor(activeTool, rt),
    leftTools: buildRailToolGroups(runtime.registry.list(), rt.toolSnapshot.activeToolId),
    railCallbacks,
    chrome: measuredChrome,
    uiMode,
    bottomTabs: buildBottomTabItems(rt.doc, uiMode),
    showSketchDimensions: step2.showSketchDimensions,
    ...deviceUiFields(deps.deviceUi),
    ...deps.modeHandlers,
    ...desktopAssembleFields(modelUi, deps.showToast),
    sketchOnFaceContext: deps.sketchOnFace.contextMenuOption,
    selectOtherContext: deps.selectOther.contextOption,
    sketchLayers: buildSketchLayersProps(runtime, rt),
  });
}

function useBaseScreenProps(deps: BaseScreenPropsDeps) {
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
        solids: modelUi.solids,
      }),
      sketchOnFace: deps.sketchOnFace,
      movePreview: move.preview,
      splitPreviewPlanes: ws.split.previewPlanes,
      sketchMoveGizmo: move.sketchGizmo,
      construct: ws.construct,
      showLockedViewGrid: deps.deviceUi.showLockedViewGrid,
    },
    railCallbacks,
  );
  const measuredChrome = withAlignLayer(
    withMeasureLayer(chrome, runtime, rt, ui.aux.measureView, ui.partMeasure, modelUi.solids),
    rt,
    ui.partAlign,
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
      hint: sketchOnFace.changePlaneHint ?? assembled.hint,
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
    buildControllerExtraFlags(deps),
    ws.solidTools,
  );
}

function useControllerScreenProps(
  deps: Omit<Parameters<typeof useBaseScreenProps>[0], 'selectOther'>,
) {
  const { rt, ui, ws } = deps;
  const selectOther = useSelectOtherFor(deps.runtime, rt, ws, deps.showToast);
  const baseScreen = withArrayScreenProps(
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
    useArraySession(arrayDepsFor(deps)),
    ws.uiMode,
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

export function useControllerWorkspaces(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  activeTool: Tool | null,
  showToast: ReturnType<typeof useToastNotifier>['showToast'],
  clearToast: ReturnType<typeof useToastNotifier>['clearToast'],
  onEditSketch: (sketchId: NodeId) => void,
  onStartBoxPreview?: (motion: MotionProjectData, title: string) => Promise<void> | void,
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
  const outliner = useOutliner(
    runtime,
    (id: NodeId) => {
      modelUi.booleanSession.pickBody(id);
    },
    onEditSketch,
    outlinerWorkspaceCallbacks(runtime, rt, modelUi, construct, showToast),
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
  );
  refs.sketchOnFaceShortcutRef.current = sketchOnFace.onCreateSketchOnFace;
  refs.changePlaneTapRef.current = sketchOnFace.onTap;
  const modes = useCamAndMaterialsController({
    runtime,
    doc: rt.doc,
    camera: rt.camera,
    viewport: rt.viewport,
    ws,
    ui,
    showToast,
  });
  refs.svgEnterWithRef.current = (fn) => {
    if (modes.svgMode.active) fn();
    else void modes.svgMode.enter(fn);
  };
  refs.svgExtrudeRef.current = modes.svgMode.openSvgExtrude;
  refs.editSketchRef.current = modes.modeHandlers.openSketchById;
  refs.animateBoxRef.current = modes.motionMode.startBoxPreview;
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
    showToast,
  });
  refs.globalUndoRef.current = globalUndo.performGlobalUndo;
  refs.globalRedoRef.current = globalUndo.performGlobalRedo;
  return { sketchOnFace, ...modes };
}

function undoOverrideArgs(refs: ReturnType<typeof useControllerActionRefs>) {
  return {
    onUndoOverride: () => {
      refs.globalUndoRef.current();
    },
    onRedoOverride: () => {
      refs.globalRedoRef.current();
    },
  };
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
  const ws = useWithSolidTools(
    runtime,
    rt.doc,
    useControllerWorkspaces(
      runtime,
      rt,
      activeTool,
      showToast,
      clearToast,
      (id) => {
        refs.editSketchRef.current(id);
      },
      (motion, title) => refs.animateBoxRef.current(motion, title),
    ),
    showToast,
  );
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
    onExtrudeShortcut: () => {
      refs.extrudeShortcutRef.current();
    },
    onSketchOnFace: () => refs.sketchOnFaceShortcutRef.current(),
    onChangePlaneTap: (e) => refs.changePlaneTapRef.current(e),
    onEnterSvgModeWith: (fn) => {
      refs.svgEnterWithRef.current(fn);
    },
    onOpenSvgExtrude: () => {
      refs.svgExtrudeRef.current();
    },
    onDeleteSelectedFeature: () => refs.deleteSelectedFeatureRef.current(),
    ...undoOverrideArgs(refs),
  });
  const { sketchOnFace, cam, materials, meshMode, svgMode, scanMode, motionMode, modeHandlers } =
    useWiredControllerModes(runtime, rt, ws, ui, refs, showToast);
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
    modeHandlers,
    sketchOnFace,
    deleteSelectedFeatureRef: refs.deleteSelectedFeatureRef,
    cam,
    materials,
    meshMode,
    svgMode,
    scanMode,
    motionMode,
  });
}
