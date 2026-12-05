import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { NodeId, Tool } from '@3da/core';
import { useBackNavigation, type OpenMenuKind, type SketchScreenProps } from '@3da/ui';
import { useDeviceUiSettings } from './deviceUiSettings';
import { useFileWorkspace } from './files/useFileWorkspace';
import type { ProjectFilesWorkspace } from './files/useProjectFiles';
import { buildModelNumberPadBridges, composeModelScreenProps } from './model/composeModelScreen';
import {
  cancelAnyMove,
  desktopAssembleFields,
  deviceUiFields,
  dialogScopeKeyFor,
  faceRailArgs,
  numericKeysForTool,
  railCallbacksFor,
  viewportModelFor,
  visibleToolLabelFor,
} from './sketchControllerWiring';
import { useMoveChromeSync, useMoveFor } from './move/moveWiring';
import type { MoveSession } from './move/useMoveSession';
import {
  createExtrudeShortcutRunner,
  resolveUiMode,
  useSplitControllerFor,
} from './split/splitControllerHelpers';
import type { SplitSession } from './split/useSplitSession';
import { useModelWorkspace, type ModelWorkspace } from './model/useModelWorkspace';
import { COMMAND_CATALOG } from './commandCatalog';
import { useModeAndTabHandlers } from './modeTabHandlers';
import { overlayActionArgs } from './overlayActionArgs';
import { withMeasureLayer } from './measure/measureChrome';
import { useSketchAuxTools } from './sketchAux';
import { buildSketchLayersProps } from './sketch/useSketchLayers';
import { useMachineExport, type MachineExportSession } from './machine/useMachineExport';
import { useSketchToolHandlers } from './sketchToolHandlers';
import { useOutliner, type OutlinerWorkspace } from './outliner/useOutliner';
import type { AppRuntime } from './runtime';
import {
  buildBlockedMovePromptProps,
  buildBottomTabItems,
  createBackActionExecutor,
  useIdleMergeToast,
  useLastEditedSketchTracker,
  useRuntimeSubscriptions,
  useToastNotifier,
  useUiOverlayState,
} from './sketchControllerHelpers';
import { assembleSketchScreenProps } from './sketchScreenAssembler';
import { buildRailToolGroups } from './sketchViewModel';
import {
  useNumberPadControls,
  useRuntimeActionHooks,
  type CustomNumberPadBridge,
} from './useSketchNumberPad';
import { useRailAndViewChrome } from './useSketchViewChrome';
import { useStep2Controller } from './useStep2Controller';
import { useSketchOnFace } from './sketch-on-face/useSketchOnFace';
import { DIMENSION_TOOL_ID } from '../../features/dimensions/src/index';

function useUiBridgesAndBackNav(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly modelUi: ModelWorkspace;
  readonly move: MoveSession;
  readonly split: SplitSession;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly uiState: ReturnType<typeof useUiOverlayState>;
}) {
  const { runtime, rt, numericFieldKeys, step2, modelUi, move, split, showToast, uiState } = deps;
  const dimBridge = useMemo<CustomNumberPadBridge>(
    () => ({
      isActive: step2.isEditingDimension,
      getSpec: step2.getEditDimFieldSpec,
      applyValue: step2.updateEditDimFieldValue,
    }),
    [step2.getEditDimFieldSpec, step2.isEditingDimension, step2.updateEditDimFieldValue],
  );
  const modelBridges = useMemo(
    () => buildModelNumberPadBridges(modelUi, runtime),
    [modelUi, runtime],
  );
  const dialogScopeKey = dialogScopeKeyFor(
    modelUi,
    split.open,
    move.open,
    step2.effectiveEditingDim?.dimId,
    uiState.openMenu,
    rt.toolSnapshot.activeToolId,
  );
  const pad = useNumberPadControls(
    runtime,
    numericFieldKeys,
    [dimBridge, ...modelBridges, move.bridge, split.bridge],
    dialogScopeKey,
  );
  useEffect(() => {
    modelUi.bindMoveFieldOpener((key) => {
      pad.openField(key);
    });
  }, [modelUi, pad]);
  useMoveChromeSync(move.open || split.open, uiState.setOpenMenu, pad.clearPad);
  useReferenceDimensionAutoOpen(rt, pad);
  const handlers = useSketchToolHandlers({
    runtime,
    pad,
    step2,
    cancelMove: () => cancelAnyMove(modelUi, move),
    showToast,
    ...uiState,
  });
  const blockedPromptOpen = Boolean(
    buildBlockedMovePromptProps(rt.doc, rt.toolSnapshot.activeToolId, rt.idleNode, runtime),
  );
  const backNav = useBackNavigation({
    getState: () => ({
      leaveAppPromptOpen: uiState.leaveAppPromptOpen,
      leaveToolPromptOpen: uiState.pendingLeave !== null,
      blockedMovePromptOpen: blockedPromptOpen,
      numberPadOpen: pad.padState !== null,
      openMenu: uiState.openMenu,
      activeToolId: rt.toolSnapshot.activeToolId,
      canLeave: rt.toolSnapshot.canLeave,
    }),
    onAction: createBackActionExecutor(
      uiState.setLeaveAppPromptOpen,
      uiState.setPendingLeave,
      runtime.idleNodeController.dismissPendingBlockedFix,
      pad.clearPad,
      uiState.setOpenMenu,
      handlers.requestLeaveOrSwitch,
    ),
  });
  return { pad, handlers, backNav, blockedPromptOpen };
}

function commandSearchFor(
  ui: {
    readonly setOpenMenu: (menu: OpenMenuKind) => void;
    readonly aux: { readonly runCommand: (id: string) => void };
  },
  desktop: boolean,
) {
  return {
    commands: desktop
      ? COMMAND_CATALOG
      : COMMAND_CATALOG.filter((command) => !command.id.startsWith('svg.')),
    onRun: (id: string) => {
      ui.setOpenMenu('none');
      ui.aux.runCommand(id);
    },
    onClose: () => {
      ui.setOpenMenu('none');
    },
  };
}

function useReferenceDimensionAutoOpen(
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  pad: ReturnType<typeof useNumberPadControls>,
): void {
  const isDimActive = rt.toolSnapshot.activeToolId === DIMENSION_TOOL_ID;
  const dimType = rt.toolSnapshot.paramValues.dimType?.value;
  const refPairKey =
    isDimActive &&
    dimType !== 'reference' &&
    typeof rt.toolSnapshot.paramValues.refPairKey?.value === 'string'
      ? rt.toolSnapshot.paramValues.refPairKey.value
      : '';
  const lastPairRef = useRef('');

  useEffect(() => {
    if (isDimActive && dimType === 'reference' && pad.padState?.fieldKey === 'value') {
      pad.clearPad();
    }
    if (refPairKey && refPairKey !== lastPairRef.current) {
      lastPairRef.current = refPairKey;
      pad.openField('value');
    } else if (!refPairKey) {
      lastPairRef.current = '';
    }
  }, [dimType, isDimActive, pad, refPairKey]);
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
  move: MoveSession,
  split: SplitSession,
  machineExport: MachineExportSession,
) {
  const uiState = useUiOverlayState();
  const { setPopupCollapsed } = uiState;
  useEffect(() => {
    if (!rt.toolSnapshot.activeToolId) {
      setPopupCollapsed(false);
    }
  }, [rt.toolSnapshot.activeToolId, setPopupCollapsed]);
  const { pad, handlers, backNav, blockedPromptOpen } = useUiBridgesAndBackNav({
    runtime,
    rt,
    activeTool,
    numericFieldKeys,
    step2,
    modelUi,
    move,
    split,
    showToast,
    uiState,
  });
  const aux = useSketchAuxTools(runtime);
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
      uiState,
      pad,
      step2,
      handlers,
      blockedPromptOpen,
      aux,
      move,
      split,
      machineExportOpen: machineExport.open,
      onOpenMachineExport: machineExport.openExportMachine,
      onCloseMachineExport: machineExport.closeExportMachine,
    }),
  );
  return { ...uiState, pad, handlers, backNav, aux };
}

function useRailChromeFor(
  deps: {
    readonly runtime: AppRuntime;
    readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
    readonly showToast: ReturnType<typeof useToastNotifier>['showToast'];
    readonly ui: ReturnType<typeof useUiOverlayWiring>;
    readonly modelUi: ReturnType<typeof useModelWorkspace>;
    readonly outliner: ReturnType<typeof useOutliner>;
    readonly uiMode: 'sketch' | 'part';
    readonly sketchOnFace: ReturnType<typeof useSketchOnFace>;
  },
  railCallbacks: ReturnType<typeof railCallbacksFor>,
) {
  const { runtime, rt, ui, modelUi, outliner, uiMode } = deps;
  return useRailAndViewChrome({
    runtime,
    rt,
    openMenu: ui.openMenu,
    setOpenMenu: ui.setOpenMenu,
    uiMode,
    railCallbacks,
    ...faceRailArgs(deps.sketchOnFace),
    showToast: deps.showToast,
    solids: modelUi.solids,
    toolPreview: modelUi.toolPreview,
    selectedSolids: modelUi.selectedSolids,
    hoveredSolids: modelUi.hoveredSolids,
    selectMode: modelUi.selectMode,
    xray: modelUi.xray,
    moveGizmo: modelUi.moveGizmo.renderState,
    extrudeOpen: modelUi.extrudeOpen || modelUi.revolveOpen || modelUi.holeOpen,
    booleanOpen: modelUi.booleanSession.open || modelUi.fillet.draft !== null,
    outlinerSelectedNodeId: outliner.selectedNodeId,
    onButtonHint: ui.setButtonHint,
  });
}

function useControllerScreenProps(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly toast: ReturnType<typeof useToastNotifier>['toast'];
  readonly showToast: ReturnType<typeof useToastNotifier>['showToast'];
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly ui: ReturnType<typeof useUiOverlayWiring>;
  readonly modelUi: ReturnType<typeof useModelWorkspace>;
  readonly outliner: ReturnType<typeof useOutliner>;
  readonly files: ProjectFilesWorkspace;
  readonly uiMode: 'sketch' | 'part';
  readonly deviceUi: ReturnType<typeof useDeviceUiSettings>;
  readonly modeHandlers: ReturnType<typeof useModeAndTabHandlers>;
  readonly move: MoveSession;
  readonly sketchOnFace: ReturnType<typeof useSketchOnFace>;
  readonly split: SplitSession;
  readonly machineExport: MachineExportSession;
}) {
  const { runtime, rt, activeTool, step2, ui, modelUi, outliner, files, uiMode, move, split } =
    deps;
  const vm = viewportModelFor(
    rt,
    step2,
    ui,
    move.pickedIds,
    deps.sketchOnFace.referenceBroken,
    deps.machineExport.open,
  );
  const railCallbacks = railCallbacksFor(runtime, ui, step2, modelUi, move);
  const chrome = useRailChromeFor(deps, railCallbacks);
  const assembled = assembleSketchScreenProps({
    runtime,
    rt,
    toast: deps.toast,
    activeTool,
    numericFieldKeys: deps.numericFieldKeys,
    step2,
    ui,
    vm,
    visibleToolLabel: visibleToolLabelFor(activeTool, rt),
    leftTools: buildRailToolGroups(runtime.registry.list(), rt.toolSnapshot.activeToolId),
    railCallbacks,
    chrome: withMeasureLayer(chrome, runtime, rt, ui.aux.measureView),
    uiMode,
    bottomTabs: buildBottomTabItems(rt.doc, uiMode),
    showSketchDimensions: step2.showSketchDimensions,
    ...deviceUiFields(deps.deviceUi),
    ...deps.modeHandlers,
    ...desktopAssembleFields(modelUi, deps.showToast),
    sketchOnFaceContext: deps.sketchOnFace.contextMenuOption,
    sketchLayers: buildSketchLayersProps(runtime, rt),
  });
  return composeModelScreenProps(
    { ...assembled, commandSearch: commandSearchFor(ui, rt.viewport.width >= 1000) },
    modelUi,
    ui.pad,
    ui.setOpenMenu,
    outliner,
    files,
    move,
    split,
    deps.sketchOnFace.faceChrome,
    deps.sketchOnFace.facePlaneError,
    deps.machineExport,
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
    setOpenMenu: ui.setOpenMenu,
    showToast,
  });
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
  const split = useSplitControllerFor(runtime, rt.doc, modelUi, outliner, showToast, cancelMoveRef);
  const uiMode = resolveUiMode(rt.doc.activeSketchId, modelUi, split);
  const files = useFileWorkspace(runtime, showToast, outliner.selectedNodeId, uiMode);
  const machineExport = useMachineExport(
    runtime,
    rt.doc,
    rt.camera,
    rt.viewport,
    outliner.selectedNodeId,
    showToast,
  );
  const move = useMoveFor(runtime, modelUi, outliner, showToast);
  cancelMoveRef.current = move.cancel;
  const numericFieldKeys = numericKeysForTool(activeTool);
  return {
    step2,
    modelUi,
    outliner,
    split,
    uiMode,
    files,
    machineExport,
    move,
    numericFieldKeys,
  };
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
    ws.move,
    ws.split,
    ws.machineExport,
  );
  extrudeShortcutRef.current = createExtrudeShortcutRunner(
    runtime,
    ws.modelUi,
    ui,
    ws.split.cancelSplit,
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
  const lastEditedRef = useLastEditedSketchTracker(rt.doc.id, rt.doc.activeSketchId);
  const modeHandlers = useModeAndTabHandlers({
    runtime,
    modelUi: ws.modelUi,
    outliner: ws.outliner,
    step2: ws.step2,
    ui,
    cancelMove: () => cancelAnyMove(ws.modelUi, ws.move),
    cancelSplit: ws.split.cancelSplit,
    lastEditedRef,
  });
  return useControllerScreenProps({
    runtime,
    rt,
    toast,
    showToast,
    activeTool,
    numericFieldKeys: ws.numericFieldKeys,
    step2: ws.step2,
    ui,
    modelUi: ws.modelUi,
    outliner: ws.outliner,
    files: ws.files,
    uiMode: ws.uiMode,
    deviceUi: useDeviceUiSettings(runtime),
    modeHandlers,
    sketchOnFace,
    move: ws.move,
    split: ws.split,
    machineExport: ws.machineExport,
  });
}
