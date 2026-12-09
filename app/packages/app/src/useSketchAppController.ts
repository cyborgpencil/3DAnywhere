import { useEffect, useRef, type ReactNode } from 'react';
import { isFeatureEnabled, type NodeId, type Tool, type ToolEvent } from '@3da/core';
import { setGridShown } from '@3da/sketch';
import type { SketchScreenProps } from '@3da/ui';
import { sketchSelectionRef } from './model/partSketchInput';
import { useCamAndMaterialsController } from './cam/useCamAndMaterialsController';
import { withCamScreenProps, type CamSession } from './cam/useCamSession';
import { withMaterialsScreenProps, type MaterialsSession } from './materials/useMaterialsSession';
import { useDeviceUiSettings } from './deviceUiSettings';
import { composeModelScreenProps } from './model/composeModelScreen';
import { useSelectOtherFor, type SelectOtherWiring } from './selectOther/useSelectOther';
import {
  commandSearchFor,
  desktopAssembleFields,
  deviceUiFields,
  moveEntityPreviewFor,
  numericKeysForTool,
  railCallbacksFor,
  useRailChromeFor,
  useUiBridgesAndBackNav,
  useViewportModelFor,
  visibleToolLabelFor,
} from './sketchControllerWiring';
import type { MoveSession } from './move/useMoveSession';
import { createExtrudeShortcutRunner } from './split/splitControllerHelpers';
import type { SplitSession } from './split/useSplitSession';
import { useSplitAndPatternFor } from './pattern/patternControllerHelpers';
import type { PatternSession } from './pattern/usePatternSession';
import { useModelWorkspace, type ModelWorkspace } from './model/useModelWorkspace';
import { overlayActionArgs } from './overlayActionArgs';
import {
  usePartMeasureForController,
  withMeasureLayer,
  withPartMeasureModelUi,
} from './measure/measureChrome';
import { useSketchAuxTools } from './sketchAux';
import { resolveRightSliderForController } from './rightSliderMapping';
import { buildSketchLayersProps } from './sketch/useSketchLayers';
import {
  withImageModelUi,
  withProjectImagesScreenProps,
  type ProjectImageSessions,
} from './images/useProjectImageSessions';
import { withArtworkScreenProps, type ArtworkSessions } from './machine/artworkSessions';
import type { MachineExportSession } from './machine/useMachineExport';
import { useOutliner, type OutlinerWorkspace } from './outliner/useOutliner';
import { useConstructSession } from './construct/useConstructSession';
import { useWithSolidTools, type SolidToolsSession } from './solid-tools/useSolidToolsSession';
import type { AppRuntime } from './runtime';
import {
  buildBottomTabItems,
  useIdleMergeToast,
  useRuntimeSubscriptions,
  useToastNotifier,
} from './sketchControllerHelpers';
import {
  constructActionCallbacks,
  useCollapseOnIdleTool,
  useSketchOnFaceFor,
  useSubToolWorkspaces,
  useSyncSketchSelectOptions,
  useUiOverlayState,
} from './sketchSubToolWorkspaces';
import { assembleSketchScreenProps } from './sketchScreenAssembler';
import { useArraySession, withArrayScreenProps } from './array/useArraySession';
import { buildRailToolGroups } from './sketchViewModel';
import { useRuntimeActionHooks } from './useSketchNumberPad';
import { useStep2Controller } from './useStep2Controller';
import { useWorkspacePersistence } from './workspaceState/useWorkspacePersistence';

type UiOverlayWiringDeps = {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly modelUi: ModelWorkspace;
  readonly outliner: OutlinerWorkspace;
  readonly onExportProject: (() => void) | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly clearToast: () => void;
  readonly onExtrudeShortcut: () => void;
  readonly onSketchOnFace: () => boolean;
  readonly onChangePlaneTap: (event: ToolEvent) => boolean;
  readonly move: MoveSession;
  readonly split: SplitSession;
  readonly pattern: PatternSession;
  readonly machineExport: MachineExportSession;
  readonly artwork: ArtworkSessions;
  readonly projectImages: ProjectImageSessions;
  readonly uiMode: 'sketch' | 'part';
  readonly construct: ReturnType<typeof useConstructSession>;
  readonly solidTools: SolidToolsSession;
};

function useUiOverlayWiring(deps: UiOverlayWiringDeps) {
  const uiState = useUiOverlayState();
  useSyncSketchSelectOptions(deps.runtime, uiState);
  useCollapseOnIdleTool(deps.rt.toolSnapshot.activeToolId, uiState.setPopupCollapsed);
  const { pad, handlers, backNav, blockedPromptOpen } = useUiBridgesAndBackNav({
    runtime: deps.runtime,
    rt: deps.rt,
    activeTool: deps.activeTool,
    numericFieldKeys: deps.numericFieldKeys,
    step2: deps.step2,
    modelUi: deps.modelUi,
    move: deps.move,
    split: deps.split,
    pattern: deps.pattern,
    artwork: deps.artwork,
    projectImages: deps.projectImages,
    showToast: deps.showToast,
    clearToast: deps.clearToast,
    uiState,
  });
  const aux = useSketchAuxTools(deps.runtime);
  const partMeasure = usePartMeasureForController({
    runtime: deps.runtime,
    modelUi: deps.modelUi,
    uiMode: deps.uiMode,
    splitOpen: deps.split.open,
    patternOpen: deps.pattern.open,
    onClearPointMeasure: aux.cancel,
  });
  useRuntimeActionHooks(
    overlayActionArgs({
      ...deps,
      uiState,
      pad,
      handlers,
      blockedPromptOpen,
      aux,
      partMeasure,
      machineExportOpen: deps.machineExport.open,
      onOpenMachineExport: deps.machineExport.openExportMachine,
      onCloseMachineExport: deps.machineExport.closeExportMachine,
      ...constructActionCallbacks(uiState, deps.construct),
    }),
  );
  return { ...uiState, pad, handlers, backNav, aux, partMeasure };
}

type BaseScreenPropsDeps = {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly toast: ReturnType<typeof useToastNotifier>['toast'];
  readonly showToast: ReturnType<typeof useToastNotifier>['showToast'];
  readonly clearToast: ReturnType<typeof useToastNotifier>['clearToast'];
  readonly activeTool: Tool | null;
  readonly ui: ReturnType<typeof useUiOverlayWiring>;
  readonly ws: ReturnType<typeof useControllerWorkspaces> & {
    readonly solidTools: SolidToolsSession;
  };
  readonly deviceUi: ReturnType<typeof useDeviceUiSettings>;
  readonly modeHandlers: ReturnType<typeof useCamAndMaterialsController>['modeHandlers'];
  readonly sketchOnFace: ReturnType<typeof useSketchOnFaceFor>;
  readonly selectOther: SelectOtherWiring;
  readonly cam: CamSession;
  readonly materials: MaterialsSession;
};

function useBaseScreenProps(deps: BaseScreenPropsDeps) {
  const { runtime, rt, activeTool, ui, ws } = deps;
  const { step2, modelUi, outliner, uiMode, move, artwork, machineExport } = ws;
  const gridVisible = rt.snapSettings.showGrid;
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
    artwork.anyOpen || machineExport.open || ws.projectImages.anyOpen,
    moveEntityPreviewFor(rt.doc.activeSketchId, move),
    gridVisible,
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
      uiMode: deps.cam.active ? 'cam' : uiMode,
      camOverlay: deps.cam.overlay,
      sketchOnFace: deps.sketchOnFace,
      movePreview: move.preview,
      sketchMoveGizmo: move.sketchGizmo,
      construct: ws.construct,
      showLockedViewGrid: deps.deviceUi.showLockedViewGrid,
    },
    railCallbacks,
  );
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
    chrome: withMeasureLayer(
      chrome,
      runtime,
      rt,
      ui.aux.measureView,
      ui.partMeasure,
      modelUi.solids,
    ),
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

function arrayDepsFor(
  deps: Pick<Parameters<typeof useBaseScreenProps>[0], 'runtime' | 'rt' | 'ws' | 'showToast'>,
): Parameters<typeof useArraySession>[0] {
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

function buildControllerExtraFlags(deps: Omit<BaseScreenPropsDeps, 'selectOther'>) {
  const { rt, ui, ws, sketchOnFace, cam } = deps;
  return {
    blocked:
      ui.openMenu !== 'none' ||
      ui.partMeasure.armed ||
      ws.artwork.anyOpen ||
      ws.projectImages.anyOpen ||
      ws.machineExport.open ||
      cam.active,
    camActive: cam.active,
    showLockedViewGrid: rt.snapSettings.showGrid,
    onToggleLockedViewGrid: () => {
      deps.runtime.snapSettings.update((s) => setGridShown(s, !s.showGrid));
    },
    onSwitchToSketch: deps.modeHandlers.onSelectModeSketch,
    constructChrome: ws.construct.panelChrome,
    solidToolsChrome: ws.solidTools.panelChrome,
    solidToolsOpen: ws.solidTools.open,
    partMoreItems: ws.solidTools.partMoreItems,
    paintRadiusPx: ui.paintRadiusPx,
    newSketchPick:
      ui.openMenu === 'new-sketch'
        ? {
            onHover: sketchOnFace.onNewSketchCanvasHover,
            onTap: sketchOnFace.onNewSketchCanvasTap,
          }
        : undefined,
  };
}

function useControllerScreenProps(
  deps: Omit<Parameters<typeof useBaseScreenProps>[0], 'selectOther'>,
) {
  const { rt, ui, ws, sketchOnFace } = deps;
  const selectOther = useSelectOtherFor(deps.runtime, rt, ws, deps.showToast);
  const assembled = useBaseScreenProps({ ...deps, selectOther });
  const modelProps = composeModelScreenProps(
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
    withImageModelUi(
      withPartMeasureModelUi(ws.modelUi, ui.partMeasure, ui.aux.measurePointTap),
      ws.projectImages,
    ),
    ui.pad,
    ui.setOpenMenu,
    ws.outliner,
    ws.files,
    ws.move,
    ws.split,
    sketchOnFace.faceChrome,
    sketchOnFace.facePlaneError,
    ws.machineExport,
    selectOther,
    ws.pattern,
    buildControllerExtraFlags(deps),
    ws.solidTools,
  );
  const arraySession = useArraySession(arrayDepsFor(deps));
  const baseScreen = withArrayScreenProps(
    withProjectImagesScreenProps(
      withArtworkScreenProps(modelProps, ws.artwork, ui.pad),
      ws.projectImages,
      ui.pad,
      rt.lastInputDevice === 'mouse',
    ),
    arraySession,
    ws.uiMode,
  );
  return withMaterialsScreenProps(
    withCamScreenProps(
      {
        ...baseScreen,
        rightSlider: resolveRightSliderForController({
          deviceUi: deps.deviceUi,
          ui,
          activeTool: deps.activeTool,
          modelUi: ws.modelUi,
        }),
      },
      deps.cam,
    ),
    deps.materials,
  );
}

export function useControllerWorkspaces(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  activeTool: Tool | null,
  showToast: ReturnType<typeof useToastNotifier>['showToast'],
  clearToast: ReturnType<typeof useToastNotifier>['clearToast'],
  onEditSketch: (sketchId: NodeId) => void,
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
  const outliner = useOutliner(
    runtime,
    (id: NodeId) => {
      modelUi.booleanSession.pickBody(id);
    },
    onEditSketch,
    {
      onOpenAddPlane: construct.openAddPlane,
      onOpenAddAxis: construct.openAddAxis,
      onOpenAddPoint: construct.openAddPoint,
      onSelectNodeOverride: (id) => modelUi.hole.pickOutlinerReference(id),
      onSketchPick: (sketchId) => {
        if (!isFeatureEnabled('partSketchInputs') || rt.doc.activeSketchId !== null) return false;
        modelUi.setSelectedSolids(() => [sketchSelectionRef(sketchId)]);
        runtime.pickState.pickSketch(sketchId, 'replace');
        return true;
      },
      showToast,
    },
  );
  const cancelMoveRef = useRef<() => boolean>(() => false);
  const { split, pattern, uiMode } = useSplitAndPatternFor(
    runtime,
    rt.doc,
    modelUi,
    outliner,
    showToast,
    cancelMoveRef,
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
    outliner,
    split,
    pattern,
    uiMode,
    ...subs,
    numericFieldKeys: numericKeysForTool(activeTool),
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
  const editSketchRef = useRef<(sketchId: NodeId) => void>(() => undefined);
  const baseWs = useControllerWorkspaces(runtime, rt, activeTool, showToast, clearToast, (id) => {
    editSketchRef.current(id);
  });
  const ws = useWithSolidTools(runtime, rt.doc, baseWs, showToast);
  const extrudeShortcutRef = useRef<() => void>(() => undefined);
  const sketchOnFaceShortcutRef = useRef<() => boolean>(() => false);
  const changePlaneTapRef = useRef<(event: ToolEvent) => boolean>(() => false);
  const ui = useUiOverlayWiring({
    runtime,
    rt,
    activeTool,
    ...ws,
    onExportProject: ws.files.fileMenu.onExportProject,
    showToast,
    clearToast,
    onExtrudeShortcut: () => {
      extrudeShortcutRef.current();
    },
    onSketchOnFace: () => sketchOnFaceShortcutRef.current(),
    onChangePlaneTap: (e) => changePlaneTapRef.current(e),
  });
  extrudeShortcutRef.current = createExtrudeShortcutRunner(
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
  sketchOnFaceShortcutRef.current = sketchOnFace.onCreateSketchOnFace;
  changePlaneTapRef.current = sketchOnFace.onTap;
  const { cam, materials, modeHandlers } = useCamAndMaterialsController({
    runtime,
    doc: rt.doc,
    ws,
    ui,
    showToast,
  });
  editSketchRef.current = modeHandlers.openSketchById;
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
    cam,
    materials,
  });
}
