import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import type { NodeId, Tool, ToolEvent } from '@3da/core';
import type { SketchScreenProps } from '@3da/ui';
import { useDeviceUiSettings } from './deviceUiSettings';
import { useFileWorkspace } from './files/useFileWorkspace';
import { composeModelScreenProps } from './model/composeModelScreen';
import { useSelectOtherFor, type SelectOtherWiring } from './selectOther/useSelectOther';
import {
  cancelAnyMove,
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
import { useMoveFor } from './move/moveWiring';
import type { MoveSession } from './move/useMoveSession';
import { createExtrudeShortcutRunner } from './split/splitControllerHelpers';
import type { SplitSession } from './split/useSplitSession';
import { useSplitAndPatternFor } from './pattern/patternControllerHelpers';
import type { PatternSession } from './pattern/usePatternSession';
import { useModelWorkspace, type ModelWorkspace } from './model/useModelWorkspace';
import { useModeAndTabHandlers } from './modeTabHandlers';
import { overlayActionArgs } from './overlayActionArgs';
import {
  cancelBothMeasures,
  usePartMeasureForController,
  withMeasureLayer,
  withPartMeasureModelUi,
} from './measure/measureChrome';
import { useSketchAuxTools } from './sketchAux';
import { buildSketchLayersProps } from './sketch/useSketchLayers';
import {
  useImageWorkspacePart,
  withImageModelUi,
  withProjectImagesScreenProps,
  type ProjectImageSessions,
} from './images/useProjectImageSessions';
import {
  useArtworkSessions,
  withArtworkScreenProps,
  type ArtworkSessions,
} from './machine/artworkSessions';
import { useMachineExport, type MachineExportSession } from './machine/useMachineExport';
import { useOutliner, type OutlinerWorkspace } from './outliner/useOutliner';
import type { AppRuntime } from './runtime';
import {
  buildBottomTabItems,
  useIdleMergeToast,
  useLastEditedSketchTracker,
  useRuntimeSubscriptions,
  useToastNotifier,
  useUiOverlayState,
} from './sketchControllerHelpers';
import { assembleSketchScreenProps } from './sketchScreenAssembler';
import { buildRailToolGroups } from './sketchViewModel';
import { useRuntimeActionHooks } from './useSketchNumberPad';
import { useStep2Controller } from './useStep2Controller';
import { useSketchOnFace } from './sketch-on-face/useSketchOnFace';
import { useWorkspacePersistence } from './workspaceState/useWorkspacePersistence';

function useCollapseOnIdleTool(
  activeToolId: string | null,
  setPopupCollapsed: (v: boolean) => void,
): void {
  useEffect(() => {
    if (!activeToolId) setPopupCollapsed(false);
  }, [activeToolId, setPopupCollapsed]);
}

function useUiOverlayWiring(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  activeTool: Tool | null,
  numericFieldKeys: readonly string[],
  step2: ReturnType<typeof useStep2Controller>,
  modelUi: ModelWorkspace,
  outliner: OutlinerWorkspace,
  onExportProject: (() => void) | undefined,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  onExtrudeShortcut: () => void,
  onSketchOnFace: () => boolean,
  onChangePlaneTap: (event: ToolEvent) => boolean,
  move: MoveSession,
  split: SplitSession,
  pattern: PatternSession,
  machineExport: MachineExportSession,
  artwork: ArtworkSessions,
  projectImages: ProjectImageSessions,
  uiMode: 'sketch' | 'part',
) {
  const uiState = useUiOverlayState();
  useCollapseOnIdleTool(rt.toolSnapshot.activeToolId, uiState.setPopupCollapsed);
  const { pad, handlers, backNav, blockedPromptOpen } = useUiBridgesAndBackNav({
    runtime,
    rt,
    activeTool,
    numericFieldKeys,
    step2,
    modelUi,
    move,
    split,
    pattern,
    artwork,
    projectImages,
    showToast,
    uiState,
  });
  const aux = useSketchAuxTools(runtime);
  const partMeasure = usePartMeasureForController({
    runtime,
    modelUi,
    uiMode,
    splitOpen: split.open,
    patternOpen: pattern.open,
    onClearPointMeasure: aux.cancel,
  });
  useRuntimeActionHooks(
    overlayActionArgs({
      runtime,
      rt,
      activeTool,
      modelUi,
      outliner,
      onExportProject,
      showToast,
      onExtrudeShortcut,
      onSketchOnFace,
      onChangePlaneTap,
      uiState,
      pad,
      step2,
      handlers,
      blockedPromptOpen,
      aux,
      partMeasure,
      move,
      split,
      pattern,
      artwork,
      projectImages,
      machineExportOpen: machineExport.open,
      onOpenMachineExport: machineExport.openExportMachine,
      onCloseMachineExport: machineExport.closeExportMachine,
    }),
  );
  return { ...uiState, pad, handlers, backNav, aux, partMeasure };
}

function useBaseScreenProps(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly toast: ReturnType<typeof useToastNotifier>['toast'];
  readonly showToast: ReturnType<typeof useToastNotifier>['showToast'];
  readonly activeTool: Tool | null;
  readonly ui: ReturnType<typeof useUiOverlayWiring>;
  readonly ws: ReturnType<typeof useControllerWorkspaces>;
  readonly deviceUi: ReturnType<typeof useDeviceUiSettings>;
  readonly modeHandlers: ReturnType<typeof useModeAndTabHandlers>;
  readonly sketchOnFace: ReturnType<typeof useSketchOnFace>;
  readonly selectOther: SelectOtherWiring;
}) {
  const { runtime, rt, activeTool, ui, ws } = deps;
  const { step2, modelUi, outliner, uiMode, move, artwork, machineExport } = ws;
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
  );
  const railCallbacks = railCallbacksFor(runtime, ui, step2, modelUi, move, uiMode);
  const chrome = useRailChromeFor(
    {
      runtime,
      rt,
      showToast: deps.showToast,
      ui,
      modelUi,
      outliner,
      uiMode,
      sketchOnFace: deps.sketchOnFace,
      movePreview: move.preview,
    },
    railCallbacks,
  );
  return assembleSketchScreenProps({
    runtime,
    rt,
    toast: deps.toast,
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
      commandSearch: commandSearchFor(ui, rt.viewport.width >= 1000),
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
  );
  return withProjectImagesScreenProps(
    withArtworkScreenProps(modelProps, ws.artwork, ui.pad),
    ws.projectImages,
    ui.pad,
    rt.lastInputDevice === 'mouse',
  );
}

function useSketchOnFaceFor(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  uiMode: 'sketch' | 'part',
  modelUi: ModelWorkspace,
  move: MoveSession,
  ui: ReturnType<typeof useUiOverlayWiring>,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
) {
  return useSketchOnFace({
    runtime,
    doc: rt.doc,
    camera: rt.camera,
    viewport: rt.viewport,
    uiMode,
    extrudeOpen:
      modelUi.extrudeOpen ||
      modelUi.revolveOpen ||
      modelUi.booleanSession.open ||
      modelUi.holeOpen ||
      modelUi.fillet.draft !== null,
    moveOpen: modelUi.moveGizmo.open || move.open,
    built: modelUi.lastRebuild ?? null,
    builtMeshes: modelUi.builtMeshes ?? [],
    selectedSolids: modelUi.selectedSolids,
    setSelectedSolids: (fn) => {
      modelUi.setSelectedSolids((prev) => [...fn(prev)]);
    },
    openMenu: ui.openMenu,
    setOpenMenu: ui.setOpenMenu,
    showToast,
  });
}

function useSubToolWorkspaces(args: {
  runtime: AppRuntime;
  rt: ReturnType<typeof useRuntimeSubscriptions>;
  modelUi: ReturnType<typeof useModelWorkspace>;
  outliner: ReturnType<typeof useOutliner>;
  split: SplitSession;
  pattern: PatternSession;
  uiMode: 'sketch' | 'part';
  showToast: ReturnType<typeof useToastNotifier>['showToast'];
  cancelMoveRef: RefObject<() => boolean>;
}) {
  const { runtime, rt, modelUi, outliner, split, pattern, uiMode, showToast, cancelMoveRef } = args;
  const cancelHatchRef = useRef<() => boolean>(() => false);
  const cancelImagesRef = useRef<() => boolean>(() => false);
  const cancelAllSubTools = () => {
    split.cancelSplit();
    pattern.cancelPattern();
    cancelMoveRef.current();
    cancelHatchRef.current();
    cancelImagesRef.current();
    machineExport.closeExportMachine();
  };
  const files = useFileWorkspace(runtime, showToast, outliner.selectedNodeId, uiMode, (target) => {
    cancelAllSubTools();
    modelUi.onExtrudeSvgSketch(target);
  });
  const machineExport = useMachineExport(
    runtime,
    rt.doc,
    rt.camera,
    rt.viewport,
    outliner.selectedNodeId,
    showToast,
    () => {
      cancelHatchRef.current();
      cancelImagesRef.current();
    },
  );
  const move = useMoveFor(runtime, modelUi, outliner, showToast);
  cancelMoveRef.current = move.cancel;
  const artwork = useArtworkSessions({
    runtime,
    doc: rt.doc,
    camera: rt.camera,
    viewport: rt.viewport,
    showToast,
    model: modelUi,
    onBeforeOpen: cancelAllSubTools,
  });
  cancelHatchRef.current = artwork.cancelAll;
  const projectImages = useImageWorkspacePart({
    runtime,
    doc: rt.doc,
    camera: rt.camera,
    viewport: rt.viewport,
    modelUi,
    outlinerSelectedId: outliner.selectedNodeId,
    showToast,
    onBeforeOpen: cancelAllSubTools,
  });
  cancelImagesRef.current = projectImages.cancel;
  return { files, machineExport, move, artwork, projectImages };
}

function useControllerWorkspaces(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  activeTool: Tool | null,
  showToast: ReturnType<typeof useToastNotifier>['showToast'],
) {
  const step2 = useStep2Controller({
    runtime,
    doc: rt.doc,
    activeToolId: rt.toolSnapshot.activeToolId,
    showToast,
  });
  const modelUi = useModelWorkspace(runtime, showToast);
  const outliner = useOutliner(runtime, (id: NodeId) => {
    modelUi.booleanSession.pickBody(id);
  });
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
    cancelMoveRef,
  });
  return {
    step2,
    modelUi,
    outliner,
    split,
    pattern,
    uiMode,
    ...subs,
    numericFieldKeys: numericKeysForTool(activeTool),
  };
}

function useControllerModeHandlers(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  ws: ReturnType<typeof useControllerWorkspaces>,
  ui: ReturnType<typeof useUiOverlayWiring>,
) {
  const lastEditedRef = useLastEditedSketchTracker(rt.doc.id, rt.doc.activeSketchId);
  return useModeAndTabHandlers({
    runtime,
    modelUi: ws.modelUi,
    outliner: ws.outliner,
    step2: ws.step2,
    ui,
    cancelMove: () => cancelAnyMove(ws.modelUi, ws.move),
    cancelSplit: ws.split.cancelSplit,
    cancelPattern: ws.pattern.cancelPattern,
    cancelHatch: () => ws.artwork.cancelAll() || ws.projectImages.cancel(),
    cancelMeasure: () => cancelBothMeasures(ui.partMeasure, ui.aux.cancel),
    lastEditedRef,
  });
}

/** Coordinates main UI v2 sketch/part shell, number pad, back-order navigation, and runtime actions. */
export function useSketchAppController(
  runtime: AppRuntime,
): Omit<
  SketchScreenProps,
  'canvasRef' | 'updatePrompt' | 'recoveryPrompt' | 'storageFullBanner' | 'extraChildren'
> & { readonly viewChrome: ReactNode } {
  const rt = useRuntimeSubscriptions(runtime);
  const { toast, showToast } = useToastNotifier();
  useIdleMergeToast(rt.idleNode.lastOutcome, showToast);
  const activeTool = runtime.toolManager.getActiveTool();
  const ws = useControllerWorkspaces(runtime, rt, activeTool, showToast);
  const extrudeShortcutRef = useRef<() => void>(() => undefined);
  const sketchOnFaceShortcutRef = useRef<() => boolean>(() => false);
  const changePlaneTapRef = useRef<(event: ToolEvent) => boolean>(() => false);
  const ui = useUiOverlayWiring(
    runtime,
    rt,
    activeTool,
    ws.numericFieldKeys,
    ws.step2,
    ws.modelUi,
    ws.outliner,
    ws.files.fileMenu.onExportProject,
    showToast,
    () => {
      extrudeShortcutRef.current();
    },
    () => sketchOnFaceShortcutRef.current(),
    (event) => changePlaneTapRef.current(event),
    ws.move,
    ws.split,
    ws.pattern,
    ws.machineExport,
    ws.artwork,
    ws.projectImages,
    ws.uiMode,
  );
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
  const modeHandlers = useControllerModeHandlers(runtime, rt, ws, ui);
  const deviceUi = useDeviceUiSettings(runtime);
  useWorkspacePersistence(runtime, rt, ws, ui, showToast);
  return useControllerScreenProps({
    runtime,
    rt,
    toast,
    showToast,
    activeTool,
    ui,
    ws,
    deviceUi,
    modeHandlers,
    sketchOnFace,
  });
}
