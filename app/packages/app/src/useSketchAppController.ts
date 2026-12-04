import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { NodeId, Tool } from '@3da/core';
import { useBackNavigation, type OpenMenuKind, type SketchScreenProps } from '@3da/ui';
import { useDeviceUiSettings } from './deviceUiSettings';
import { useFileWorkspace } from './files/useFileWorkspace';
import type { ProjectFilesWorkspace } from './files/useProjectFiles';
import {
  buildModelNumberPadBridges,
  composeModelScreenProps,
  routeMoveStart,
} from './model/composeModelScreen';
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
import { useSketchToolHandlers } from './sketchToolHandlers';
import { useOutliner, type OutlinerWorkspace } from './outliner/useOutliner';
import type { AppRuntime } from './runtime';
import {
  buildBlockedMovePromptProps,
  buildBottomTabItems,
  buildRailAndMenuCallbacks,
  createBackActionExecutor,
  useIdleMergeToast,
  useLastEditedSketchTracker,
  useRuntimeSubscriptions,
  useToastNotifier,
  useUiOverlayState,
} from './sketchControllerHelpers';
import { assembleSketchScreenProps } from './sketchScreenAssembler';
import { buildRailToolGroups, buildSketchViewportModel } from './sketchViewModel';
import {
  useNumberPadControls,
  useRuntimeActionHooks,
  type CustomNumberPadBridge,
} from './useSketchNumberPad';
import { useRailAndViewChrome } from './useSketchViewChrome';
import { useStep2Controller } from './useStep2Controller';
import { useSketchOnFace } from './sketch-on-face/useSketchOnFace';

/** Closes the 3D gizmo or the Move card, whichever is open (true when one was open). */
function cancelAnyMove(modelUi: ModelWorkspace, move: MoveSession): boolean {
  const gizmoOpen = modelUi.moveGizmo.open;
  if (gizmoOpen) modelUi.moveGizmo.cancelMove();
  return move.cancel() || gizmoOpen;
}

function dialogScopeKeyFor(
  modelUi: ModelWorkspace,
  splitOpen: boolean,
  moveOpen: boolean,
  editingDimId: NodeId | undefined,
  openMenu: OpenMenuKind,
  activeToolId: string | null,
): string {
  if (modelUi.extrudeOpen) return 'extrude';
  if (splitOpen) return 'split';
  if (modelUi.holeOpen) return 'hole';
  if (modelUi.moveGizmo.open || moveOpen) return 'move';
  if (editingDimId) return `dim:${editingDimId}`;
  if (openMenu === 'snap') return 'snap';
  return activeToolId ?? 'none';
}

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

function viewportModelFor(
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  step2: ReturnType<typeof useStep2Controller>,
  ui: { readonly aux: { readonly hint: string | null } },
  moveIds: readonly string[],
) {
  return buildSketchViewportModel({
    doc: rt.doc,
    camera: rt.camera,
    viewport: rt.viewport,
    gridSizeMm: rt.snapSettings.gridSizeMm,
    showGrid: rt.snapSettings.showGrid,
    sketchSelection: rt.sketchSelection,
    toolSnapshot: rt.toolSnapshot,
    idleNode: rt.idleNode,
    lastInputDevice: rt.lastInputDevice,
    constraintIconsVisible: step2.effectiveConstraintIconsVisible,
    selectedConstraintId: step2.effectiveSelectedConstraintId,
    editContext: step2.editContext,
    showSketchDimensions: step2.showSketchDimensions,
    measureHint: ui.aux.hint,
    moveHighlightIds: moveIds,
  });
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
    }),
  );
  return { ...uiState, pad, handlers, backNav, aux };
}

function desktopAssembleFields(
  modelUi: ReturnType<typeof useModelWorkspace>,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
) {
  return {
    showToast,
    solids: modelUi.solids,
    selectedSolids: modelUi.selectedSolids,
    setSelectedSolids: modelUi.setSelectedSolids,
    extrudeOpen: modelUi.extrudeOpen || modelUi.holeOpen,
  };
}

/** Rail / menu callbacks; rail Move goes to the 3D gizmo or the Move card (see routeMoveStart). */
function railCallbacksFor(
  runtime: AppRuntime,
  ui: ReturnType<typeof useUiOverlayWiring>,
  step2: ReturnType<typeof useStep2Controller>,
  modelUi: ReturnType<typeof useModelWorkspace>,
  move: MoveSession,
) {
  return buildRailAndMenuCallbacks({
    runtime,
    setOpenMenu: ui.setOpenMenu,
    pad: ui.pad,
    step2,
    handlers: ui.handlers,
    solids: modelUi.solids,
    onMeasure: ui.aux.startMeasure,
    onConstruct: ui.aux.startConstruct,
    measureActive: ui.aux.measureArmed,
    constructActive: ui.aux.constructArmed,
    onMove: () => {
      routeMoveStart(modelUi, move);
    },
    moveActive: move.open || modelUi.moveGizmo.open,
  });
}

function faceRailArgs(sketchOnFace: ReturnType<typeof useSketchOnFace>) {
  return {
    selectedFace: sketchOnFace.selectedFaceOption,
    onCreateSketchOnFace: sketchOnFace.onCreateSketchOnFace,
  };
}

function visibleToolLabelFor(
  activeTool: Tool | null,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
): string | null {
  return activeTool && activeTool.rail.group !== 'hidden' ? rt.toolSnapshot.activeToolLabel : null;
}

function deviceUiFields(deviceUi: ReturnType<typeof useDeviceUiSettings>) {
  return {
    sizeScale: deviceUi.sizeScale,
    snapStrengthPx: deviceUi.snapStrengthPx,
    menuTransparency: deviceUi.menuTransparency,
    onChangeSizeScale: deviceUi.setSizeScale,
    onChangeSnapStrengthPx: deviceUi.setSnapStrengthPx,
    onChangeMenuTransparency: deviceUi.setMenuTransparency,
  };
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
}) {
  const { runtime, rt, activeTool, step2, ui, modelUi, outliner, files, uiMode, move, split } =
    deps;
  const vm = viewportModelFor(rt, step2, ui, move.pickedIds);
  const visibleToolLabel = visibleToolLabelFor(activeTool, rt);
  const railCallbacks = railCallbacksFor(runtime, ui, step2, modelUi, move);
  const chrome = useRailAndViewChrome({
    runtime,
    rt,
    openMenu: ui.openMenu,
    setOpenMenu: ui.setOpenMenu,
    uiMode,
    railCallbacks,
    ...faceRailArgs(deps.sketchOnFace),
    showToast: deps.showToast,
    solids: modelUi.solids,
    selectedSolids: modelUi.selectedSolids,
    hoveredSolids: modelUi.hoveredSolids,
    selectMode: modelUi.selectMode,
    xray: modelUi.xray,
    moveGizmo: modelUi.moveGizmo.renderState,
    extrudeOpen: modelUi.extrudeOpen || modelUi.holeOpen,
    booleanOpen: modelUi.booleanSession.open,
    outlinerSelectedNodeId: outliner.selectedNodeId,
    onButtonHint: ui.setButtonHint,
  });
  const assembled = assembleSketchScreenProps({
    runtime,
    rt,
    toast: deps.toast,
    activeTool,
    numericFieldKeys: deps.numericFieldKeys,
    step2,
    ui,
    vm,
    visibleToolLabel,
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
    extrudeOpen: modelUi.extrudeOpen || modelUi.holeOpen,
    moveOpen: modelUi.moveGizmo.open || move.open,
    built: modelUi.lastRebuild ?? null,
    builtMeshes: modelUi.builtMeshes ?? [],
    selectedSolids: modelUi.selectedSolids,
    setOpenMenu: ui.setOpenMenu,
    showToast,
  });
}

function numericKeysForTool(activeTool: Tool | null): readonly string[] {
  return (
    activeTool?.params.filter((p) => p.kind !== 'boolean' && p.kind !== 'enum').map((p) => p.key) ??
    []
  );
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
  const move = useMoveFor(runtime, modelUi, outliner, showToast);
  cancelMoveRef.current = move.cancel;
  const numericFieldKeys = numericKeysForTool(activeTool);
  const extrudeShortcutRef = useRef<() => void>(() => undefined);
  const sketchOnFaceShortcutRef = useRef<() => boolean>(() => false);
  const ui = useUiOverlayWiring(
    runtime,
    rt,
    activeTool,
    numericFieldKeys,
    step2,
    modelUi,
    outliner,
    files.fileMenu.onExportProject,
    showToast,
    () => {
      extrudeShortcutRef.current();
    },
    () => sketchOnFaceShortcutRef.current(),
    move,
    split,
  );
  extrudeShortcutRef.current = createExtrudeShortcutRunner(runtime, modelUi, ui, split.cancelSplit);
  const sketchOnFace = useSketchOnFaceFor(runtime, rt, uiMode, modelUi, move, ui, showToast);
  sketchOnFaceShortcutRef.current = sketchOnFace.onCreateSketchOnFace;
  const lastEditedRef = useLastEditedSketchTracker(rt.doc.id, rt.doc.activeSketchId);
  const modeHandlers = useModeAndTabHandlers({
    runtime,
    modelUi,
    outliner,
    step2,
    ui,
    cancelMove: () => cancelAnyMove(modelUi, move),
    cancelSplit: split.cancelSplit,
    lastEditedRef,
  });
  return useControllerScreenProps({
    runtime,
    rt,
    toast,
    showToast,
    activeTool,
    numericFieldKeys,
    step2,
    ui,
    modelUi,
    outliner,
    files,
    uiMode,
    deviceUi: useDeviceUiSettings(runtime),
    modeHandlers,
    sketchOnFace,
    move,
    split,
  });
}
