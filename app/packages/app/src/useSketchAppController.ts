import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { Tool } from '@3da/core';
import { useBackNavigation, type OpenMenuKind, type SketchScreenProps } from '@3da/ui';
import { useDeviceUiSettings } from './deviceUiSettings';
import { useProjectFiles } from './files/useProjectFiles';
import { composeModelScreenProps } from './model/composeModelScreen';
import { createExtrudeNumberPadBridge, isExtrudePadInvalid } from './model/extrudeNumberPad';
import { moveActionFields, useMoveChromeSync, useMoveFor } from './move/moveWiring';
import type { MoveSession } from './move/useMoveSession';
import { useModelWorkspace, type ModelWorkspace } from './model/useModelWorkspace';
import { COMMAND_CATALOG } from './commandCatalog';
import { useModeAndTabHandlers } from './modeTabHandlers';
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
  type SketchToolHandlers,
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

function useUiBridgesAndBackNav(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly modelUi: ModelWorkspace;
  readonly move: MoveSession;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly uiState: ReturnType<typeof useUiOverlayState>;
}) {
  const { runtime, rt, numericFieldKeys, step2, modelUi, move, showToast, uiState } = deps;
  const dimBridge = useMemo<CustomNumberPadBridge>(
    () => ({
      isActive: step2.isEditingDimension,
      getSpec: step2.getEditDimFieldSpec,
      applyValue: step2.updateEditDimFieldValue,
    }),
    [step2.getEditDimFieldSpec, step2.isEditingDimension, step2.updateEditDimFieldValue],
  );
  const extrudeBridge = useMemo<CustomNumberPadBridge>(
    () =>
      createExtrudeNumberPadBridge({
        isOpen: () => modelUi.extrudeOpen,
        getDraft: () => modelUi.draft,
        isOpenSketch: () => modelUi.openSketch,
        getUnits: () => runtime.store.getDocument().units,
        updateDraft: modelUi.updateExtrudeDraft,
      }),
    [modelUi.draft, modelUi.extrudeOpen, modelUi.openSketch, modelUi.updateExtrudeDraft, runtime],
  );
  const dialogScopeKey = modelUi.extrudeOpen
    ? 'extrude'
    : move.open
      ? 'move'
      : step2.effectiveEditingDim
        ? `dim:${step2.effectiveEditingDim.dimId}`
        : uiState.openMenu === 'snap'
          ? 'snap'
          : (rt.toolSnapshot.activeToolId ?? 'none');
  const pad = useNumberPadControls(
    runtime,
    numericFieldKeys,
    [dimBridge, extrudeBridge, move.bridge],
    dialogScopeKey,
  );
  useMoveChromeSync(move.open, uiState.setOpenMenu, pad.clearPad);
  const handlers = useSketchToolHandlers({
    runtime,
    pad,
    step2,
    cancelMove: move.cancel,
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

function blockedMoveFixHandlers(runtime: AppRuntime) {
  return {
    applyBlockedMoveFix: () => {
      runtime.idleNodeController.applyPendingBlockedFix();
    },
    dismissBlockedMoveFix: () => {
      runtime.idleNodeController.dismissPendingBlockedFix();
    },
  };
}

function overlayActionArgs(input: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly activeTool: Tool | null;
  readonly modelUi: ModelWorkspace;
  readonly outliner: OutlinerWorkspace;
  readonly onExportProject: (() => void) | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onExtrudeShortcut: () => void;
  readonly uiState: ReturnType<typeof useUiOverlayState>;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly handlers: SketchToolHandlers;
  readonly blockedPromptOpen: boolean;
  readonly aux: ReturnType<typeof useSketchAuxTools>;
  readonly move: MoveSession;
}) {
  const { runtime, rt, activeTool, modelUi, outliner, uiState, pad, step2, handlers, aux } = input;
  const { move } = input;
  const extrudePadInvalid = isExtrudePadInvalid(pad.padState);
  return {
    runtime,
    activeTool,
    hasActiveSketch: rt.doc.activeSketchId !== null,
    canExtrude: modelUi.hasExtrudeProfile,
    canUndo: rt.history.sessionCanUndo || rt.history.canUndo,
    canRedo: rt.history.sessionCanRedo || rt.history.canRedo,
    outlinerOpen: outliner.open,
    ...uiState,
    blockedMovePromptOpen: input.blockedPromptOpen,
    padOpen: pad.padState !== null,
    padVisible: pad.padVisible,
    isDesktopInput: rt.lastInputDevice === 'mouse',
    editingDimActive: step2.effectiveEditingDim !== null,
    extrudeOpen: modelUi.extrudeOpen,
    canApplyExtrude: modelUi.canApplyExtrude && !extrudePadInvalid,
    hasSelectedConstraint: step2.effectiveSelectedConstraintId !== null,
    paramValues: rt.toolSnapshot.paramValues,
    preview: rt.toolSnapshot.preview,
    ...blockedMoveFixHandlers(runtime),
    clearPad: pad.clearPad,
    cancelPad: pad.cancelPad,
    hidePadOnly: pad.hidePadOnly,
    clearConstraintSelection: step2.clearSelection,
    deleteSelectedConstraint: step2.onDeleteSelectedConstraint,
    applyEditDimension: () => {
      pad.flushPad();
      step2.commitEditDimension();
    },
    cancelEditDimension: () => {
      pad.clearPad();
      step2.cancelEditDimension();
    },
    applyExtrude: () => {
      pad.flushPad();
      modelUi.applyExtrude();
    },
    cancelExtrude: () => {
      pad.clearPad();
      modelUi.cancelExtrude();
    },
    onCloseOutliner: outliner.close,
    onExportProject: input.onExportProject,
    onExtrudeTap: input.onExtrudeShortcut,
    solids: modelUi.solids,
    showToast: input.showToast,
    onOpenCommandSearch: () => {
      uiState.setOpenMenu('command-search');
    },
    onMeasure: aux.startMeasure,
    ...moveActionFields(move, pad, aux),
    ...handlers,
  };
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

function commandSearchFor(ui: {
  readonly setOpenMenu: (menu: OpenMenuKind) => void;
  readonly aux: { readonly runCommand: (id: string) => void };
}) {
  return {
    commands: COMMAND_CATALOG,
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
  move: MoveSession,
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
      uiState,
      pad,
      step2,
      handlers,
      blockedPromptOpen,
      aux,
      move,
    }),
  );
  return { ...uiState, pad, handlers, backNav, aux };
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
  readonly files: ReturnType<typeof useProjectFiles>;
  readonly uiMode: 'sketch' | 'part';
  readonly deviceUi: ReturnType<typeof useDeviceUiSettings>;
  readonly modeHandlers: ReturnType<typeof useModeAndTabHandlers>;
  readonly move: MoveSession;
}) {
  const { runtime, rt, activeTool, step2, ui, modelUi, outliner, files, uiMode, move } = deps;
  const vm = viewportModelFor(rt, step2, ui, move.pickedIds);
  const visibleToolLabel =
    activeTool && activeTool.rail.group !== 'hidden' ? rt.toolSnapshot.activeToolLabel : null;
  const railCallbacks = buildRailAndMenuCallbacks({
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
    onMove: move.start,
    moveActive: move.open,
  });
  const chrome = useRailAndViewChrome({
    runtime,
    rt,
    openMenu: ui.openMenu,
    setOpenMenu: ui.setOpenMenu,
    railCallbacks,
    showToast: deps.showToast,
    solids: modelUi.solids,
    selectedSolids: modelUi.selectedSolids,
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
    chrome,
    uiMode,
    bottomTabs: buildBottomTabItems(rt.doc, uiMode),
    showSketchDimensions: step2.showSketchDimensions,
    sizeScale: deps.deviceUi.sizeScale,
    snapStrengthPx: deps.deviceUi.snapStrengthPx,
    onChangeSizeScale: deps.deviceUi.setSizeScale,
    onChangeSnapStrengthPx: deps.deviceUi.setSnapStrengthPx,
    ...deps.modeHandlers,
  });
  return composeModelScreenProps(
    { ...assembled, commandSearch: commandSearchFor(ui) },
    modelUi,
    ui.pad,
    ui.setOpenMenu,
    outliner,
    files,
    move,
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
  const outliner = useOutliner(runtime);
  const move = useMoveFor(runtime, modelUi, outliner, showToast);
  const files = useProjectFiles(runtime, showToast);
  const deviceUi = useDeviceUiSettings(runtime);
  const numericFieldKeys =
    activeTool?.params.filter((p) => p.kind !== 'boolean' && p.kind !== 'enum').map((p) => p.key) ??
    [];
  const extrudeShortcutRef = useRef<() => void>(() => undefined);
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
    move,
  );
  extrudeShortcutRef.current = () => {
    if (modelUi.hasExtrudeProfile) {
      runtime.idleNodeController.dismissPendingBlockedFix();
      ui.pad.clearPad();
      ui.setOpenMenu('none');
      modelUi.onExtrudeTap();
    }
  };
  const lastEditedRef = useLastEditedSketchTracker(rt.doc.id, rt.doc.activeSketchId);
  const uiMode: 'sketch' | 'part' =
    rt.doc.activeSketchId !== null && !modelUi.extrudeOpen ? 'sketch' : 'part';
  const modeHandlers = useModeAndTabHandlers({
    runtime,
    modelUi,
    outliner,
    step2,
    ui,
    cancelMove: move.cancel,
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
    deviceUi,
    modeHandlers,
    move,
  });
}
