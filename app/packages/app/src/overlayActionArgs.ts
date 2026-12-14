import type { Tool, ToolEvent } from '@3da/core';
import { isFilletPadInvalid } from './fillet/filletNumberPad';
import { isBridgePadInvalid } from './bridge/bridgeNumberPad';
import { isExtrudePadInvalid } from './model/extrudeNumberPad';
import { isHolePadInvalid } from './hole/holeNumberPad';
import { isRevolvePadInvalid } from './revolve/revolveNumberPad';
import { buildMoveActionBindings } from './model/composeModelScreen';
import type { ModelWorkspace } from './model/useModelWorkspace';
import type { MoveSession } from './move/useMoveSession';
import type { ArtworkSessions } from './machine/artworkSessions';
import type { ProjectImageSessions } from './images/useProjectImageSessions';
import { buildSplitActionBindings } from './split/splitWiring';
import type { SplitSession } from './split/useSplitSession';
import type { TraceSession } from './svgMode/useTraceSession';
import { buildPatternActionBindings } from './pattern/patternWiring';
import type { PatternSession } from './pattern/usePatternSession';
import type { SolidToolsSession } from './solid-tools/useSolidToolsSession';
import type { OutlinerWorkspace } from './outliner/useOutliner';
import type { AppRuntime } from './runtime';
import { runDesktopAction, type DesktopEditContext } from './desktopActions';
import {
  type SketchToolHandlers,
  type useRuntimeSubscriptions,
  type useUiOverlayState,
} from './sketchControllerHelpers';
import type { useSketchAuxTools } from './sketchAux';
import type { PartMeasureSession } from './measure/useMeasureElements';
import type { AlignSession } from './align/alignChrome';
import type { useNumberPadControls } from './useSketchNumberPad';
import type { useStep2Controller } from './useStep2Controller';

function bindDraftHandlers(
  pad: ReturnType<typeof useNumberPadControls>,
  clearTransient: () => void,
  fn: { apply: () => void; cancel: () => void; tap: () => void },
) {
  return {
    apply: () => {
      pad.flushPad();
      fn.apply();
    },
    cancel: () => {
      pad.clearPad();
      fn.cancel();
    },
    tap: () => {
      clearTransient();
      fn.tap();
    },
  };
}

function partToolOverlayHandlers(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  move: MoveSession,
  split: SplitSession,
  pattern: PatternSession | undefined,
  solidTools: SolidToolsSession | undefined,
  setOpenMenu: ReturnType<typeof useUiOverlayState>['setOpenMenu'],
) {
  const clearTransient = () => {
    pad.clearPad();
    move.cancel();
    split.cancelSplit();
    pattern?.cancelPattern();
    solidTools?.cancel();
    setOpenMenu('none');
  };
  const ext = bindDraftHandlers(pad, clearTransient, {
    apply: modelUi.applyExtrude,
    cancel: modelUi.cancelExtrude,
    tap: () => undefined,
  });
  const rev = bindDraftHandlers(pad, clearTransient, {
    apply: modelUi.applyRevolve,
    cancel: modelUi.cancelRevolve,
    tap: modelUi.onRevolveTap,
  });
  const hol = bindDraftHandlers(pad, clearTransient, {
    apply: modelUi.hole.applyDraft,
    cancel: () => {
      if (modelUi.hole.draft?.referencePicking) {
        modelUi.hole.exitReferencePicking();
        return;
      }
      modelUi.hole.cancelDraft();
    },
    tap: modelUi.onHoleTap,
  });
  const brg = bindDraftHandlers(pad, clearTransient, {
    apply: modelUi.bridge.applyDraft,
    cancel: modelUi.bridge.cancelDraft,
    tap: modelUi.onBridgeTap,
  });
  const fil = bindDraftHandlers(pad, clearTransient, {
    apply: modelUi.fillet.applyDraft,
    cancel: modelUi.fillet.cancelDraft,
    tap: modelUi.onFilletTap,
  });
  return {
    applyExtrude: ext.apply,
    cancelExtrude: ext.cancel,
    applyRevolve: rev.apply,
    cancelRevolve: rev.cancel,
    onRevolveTap: rev.tap,
    applyBoolean: modelUi.booleanSession.applyBoolean,
    cancelBoolean: modelUi.booleanSession.cancelBoolean,
    onBooleanTap: () => {
      clearTransient();
      modelUi.booleanSession.openBoolean();
    },
    applyHole: hol.apply,
    cancelHole: hol.cancel,
    onHoleTap: hol.tap,
    applyBridge: brg.apply,
    cancelBridge: brg.cancel,
    onBridgeTap: brg.tap,
    applyFillet: fil.apply,
    cancelFillet: fil.cancel,
    onFilletTap: fil.tap,
    onChamferTap: () => {
      clearTransient();
      modelUi.onChamferTap();
    },
  };
}

function imageOverlayCommandProps(input: OverlayActionInput) {
  return {
    artworkOpen: input.artwork?.anyOpen,
    canApplyArtwork: input.artwork?.canApplyActive,
    applyArtwork: input.artwork?.applyActive,
    cancelArtwork: input.artwork?.cancelAll,
    onOpenArtworkTool: input.artwork?.openTool,
    traceOpen: input.trace?.open,
    canApplyTrace: input.trace?.canApply,
    applyTrace: input.trace?.applyTrace,
    cancelTrace: input.trace?.cancelTrace,
    onOpenTrace: input.trace?.openTrace,
    onOpenSvgExtrude: input.onOpenSvgExtrude,
    onEnterSvgModeWith: input.onEnterSvgModeWith,
    projectImagesOpen: input.projectImages?.anyOpen,
    canApplyProjectImages: input.projectImages?.canApply,
    applyProjectImages: input.projectImages?.applyActive,
    cancelProjectImages: input.projectImages?.cancel,
  };
}

function solidToolsCommandBindings(
  solidTools: SolidToolsSession | undefined,
  clearTransient: () => void,
) {
  if (!solidTools) return {};
  const open = (kind: Parameters<SolidToolsSession['openTool']>[0]) => () => {
    clearTransient();
    solidTools.openTool(kind);
  };
  return {
    solidToolsOpen: solidTools.open,
    canShell: solidTools.canShell,
    applySolidTools: () => {
      solidTools.apply();
    },
    cancelSolidTools: () => {
      solidTools.cancel();
    },
    onShellTap: open('shell'),
    onDraftTap: open('draft'),
    onSweepTap: open('sweep'),
    onLoftTap: open('loft'),
    onCircularPatternTap: open('circular-pattern'),
    onMirrorBodyTap: open('mirror-body'),
    onDirectEditTap: open('direct-edit'),
  };
}

function addonOverlayCommandProps(input: OverlayActionInput) {
  return {
    constructOpen: input.constructOpen,
    cancelConstruct: input.cancelConstruct,
    onOpenAddPlane: input.onOpenAddPlane,
    onOpenAddAxis: input.onOpenAddAxis,
    onOpenAddPoint: input.onOpenAddPoint,
    paramAddonOpen: input.paramAddonOpen,
    cancelParamAddon: input.cancelParamAddon,
    onParamAddonTap: input.onParamAddonTap,
    onBoltTap: input.onBoltTap,
    onNutTap: input.onNutTap,
    onBoltToolTap: input.onBoltToolTap,
  };
}

function auxOverlayCommandProps(input: OverlayActionInput, desktop: DesktopEditContext) {
  const { uiState, aux, move } = input;
  return {
    onMeasure: () => {
      input.partAlign?.cancel();
      if (input.isPartMode) {
        aux.cancel();
        input.partMeasure?.start();
      } else {
        input.partMeasure?.cancel();
        aux.startMeasure();
      }
    },
    onAlign: () => {
      if (input.isPartMode) {
        aux.cancel();
        input.partMeasure?.cancel();
        input.partAlign?.start();
      }
    },
    onConstruct: aux.startConstruct,
    onSketchOnFace: input.onSketchOnFace,
    onStartSketchAnywhereTool: input.onStartSketchAnywhereTool,
    onCreate3DSketch: input.onCreate3DSketch,
    onStartChangePlane: input.onStartChangePlane,
    onDesktopAction: (action: Parameters<typeof runDesktopAction>[1]) =>
      runDesktopAction(desktop, action),
    onAuxTap: (event: ToolEvent) =>
      (input.sketchAlign?.onTap(event) ?? false) ||
      (input.onChangePlaneTap?.(event) ?? false) ||
      aux.onTap(event) ||
      move.onTap(event) ||
      (uiState.openMenu === 'none' && (input.trace?.onTap(event) ?? false)) ||
      (uiState.openMenu === 'none' && (input.artwork?.onTap(event) ?? false)) ||
      (uiState.openMenu === 'none' &&
        !input.isPartMode &&
        event.kind === 'tap' &&
        (input.projectImages?.onCanvasTap(event.position) ?? false)),
    onCancelAux: () => {
      const cancelledAlign = input.partAlign?.cancel() ?? false;
      const cancelledSketchAlign = input.sketchAlign?.cancel() ?? false;
      const cancelledPart = input.partMeasure?.escape() ?? false;
      const cancelledAux = aux.cancel();
      return cancelledAlign || cancelledSketchAlign || cancelledPart || cancelledAux;
    },
  };
}

function overlayCommandHandlers(input: OverlayActionInput, desktop: DesktopEditContext) {
  const { modelUi, outliner, uiState, pad, step2, move, split, pattern, solidTools } = input;
  const clearTransient = () => {
    pad.clearPad();
    move.cancel();
    split.cancelSplit();
    pattern?.cancelPattern();
    modelUi.cancelExtrude();
    modelUi.cancelRevolve();
    modelUi.booleanSession.cancelBoolean();
    modelUi.hole.cancelDraft();
    modelUi.bridge.cancelDraft();
    modelUi.fillet.cancelDraft();
    uiState.setOpenMenu('none');
  };
  return {
    applyEditDimension: () => {
      pad.flushPad();
      step2.commitEditDimension();
    },
    cancelEditDimension: () => {
      pad.clearPad();
      step2.cancelEditDimension();
    },
    ...partToolOverlayHandlers(modelUi, pad, move, split, pattern, solidTools, uiState.setOpenMenu),
    ...solidToolsCommandBindings(solidTools, clearTransient),
    ...buildMoveActionBindings(modelUi, pad, uiState.setOpenMenu, move),
    ...buildSplitActionBindings(split, pad, uiState.setOpenMenu),
    ...(pattern ? buildPatternActionBindings(pattern, pad, uiState.setOpenMenu) : {}),
    onCloseOutliner: outliner.close,
    onExportProject: input.onExportProject,
    onExtrudeTap: input.onExtrudeShortcut,
    solids: modelUi.solids,
    showToast: input.showToast,
    onOpenCommandSearch: () => {
      uiState.setOpenMenu('command-search');
    },
    machineExportOpen: input.machineExportOpen,
    onOpenMachineExport: input.onOpenMachineExport,
    onCloseMachineExport: input.onCloseMachineExport,
    ...addonOverlayCommandProps(input),
    ...imageOverlayCommandProps(input),
    ...auxOverlayCommandProps(input, desktop),
  };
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

type OverlayActionInput = {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly activeTool: Tool | null;
  readonly modelUi: ModelWorkspace;
  readonly outliner: OutlinerWorkspace;
  readonly onExportProject: (() => void) | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onExtrudeShortcut: () => void;
  readonly onSketchOnFace: (opts?: { readonly silentIfNone?: boolean }) => boolean;
  readonly onStartSketchAnywhereTool?: ((toolId: string) => void) | undefined;
  readonly onCreate3DSketch?: (() => void) | undefined;
  readonly onStartChangePlane?: (() => void) | undefined;
  readonly onChangePlaneTap?: ((event: ToolEvent) => boolean) | undefined;
  readonly uiMode?: 'sketch' | 'part' | undefined;
  readonly uiState: ReturnType<typeof useUiOverlayState>;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly handlers: SketchToolHandlers;
  readonly blockedPromptOpen: boolean;
  readonly aux: ReturnType<typeof useSketchAuxTools>;
  readonly partMeasure?: PartMeasureSession | undefined;
  readonly partAlign?: AlignSession | undefined;
  readonly sketchAlign?: {
    readonly onTap: (event: ToolEvent) => boolean;
    readonly cancel: () => boolean;
  };
  readonly isPartMode?: boolean | undefined;
  readonly move: MoveSession;
  readonly split: SplitSession;
  readonly pattern?: PatternSession | undefined;
  readonly solidTools?: SolidToolsSession | undefined;
  readonly artwork?: ArtworkSessions | undefined;
  readonly trace?: TraceSession | undefined;
  readonly onOpenSvgExtrude?: (() => void) | undefined;
  readonly onEnterSvgModeWith?: ((fn: () => void) => void) | undefined;
  readonly projectImages?: ProjectImageSessions | undefined;
  readonly machineExportOpen?: boolean | undefined;
  readonly onOpenMachineExport?: (() => void) | undefined;
  readonly onCloseMachineExport?: (() => void) | undefined;
  readonly constructOpen?: boolean | undefined;
  readonly cancelConstruct?: (() => boolean) | undefined;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onOpenAddAxis?: (() => void) | undefined;
  readonly onOpenAddPoint?: (() => void) | undefined;
  readonly paramAddonOpen?: boolean | undefined;
  readonly cancelParamAddon?: (() => boolean) | undefined;
  readonly onParamAddonTap?: (() => void) | undefined;
  readonly onBoltTap?: (() => void) | undefined;
  readonly onNutTap?: (() => void) | undefined;
  readonly onBoltToolTap?: (() => void) | undefined;
  readonly onDeleteSelectedFeature?: (() => boolean) | undefined;
};

function buildDesktopEditContext(input: OverlayActionInput): DesktopEditContext {
  const { runtime, rt, activeTool, modelUi, uiState, aux } = input;
  return {
    runtime,
    sketchOpen:
      rt.doc.activeSketchId !== null &&
      !modelUi.extrudeOpen &&
      !modelUi.revolveOpen &&
      !modelUi.holeOpen &&
      !modelUi.bridge.open &&
      !modelUi.booleanSession.open &&
      !input.split.open &&
      !input.pattern?.open &&
      !input.solidTools?.open &&
      !modelUi.fillet.draft,
    toolBusy: activeTool !== null,
    solids: modelUi.solids,
    selectedSolids: modelUi.selectedSolids,
    setSelectedSolids: (next) => {
      modelUi.setSelectedSolids(() => next);
    },
    showToast: input.showToast,
    setOpenMenu: uiState.setOpenMenu,
    onConstruct: aux.startConstruct,
    onDeleteSelectedFeature: input.onDeleteSelectedFeature,
    onSelectMode: (mode) => {
      if (!modelUi.selectionBarVisible) return false;
      if (mode === 'toggle') modelUi.onToggleBodyMode();
      else modelUi.onSelectMode(mode);
      return true;
    },
  };
}

export function overlayActionArgs(input: OverlayActionInput) {
  const { runtime, rt, activeTool, modelUi, outliner, uiState, pad, step2, handlers } = input;
  const extrudePadInvalid = isExtrudePadInvalid(pad.padState);
  const revolvePadInvalid = isRevolvePadInvalid(pad.padState);
  const holePadInvalid = isHolePadInvalid(pad.padState);
  const filletPadInvalid = isFilletPadInvalid(pad.padState);
  const desktop = buildDesktopEditContext(input);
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
    revolveOpen: modelUi.revolveOpen,
    canApplyRevolve: modelUi.canApplyRevolve && !revolvePadInvalid,
    booleanOpen: modelUi.booleanSession.open,
    holeOpen: modelUi.holeOpen,
    canHole: modelUi.canHole,
    canApplyHole: modelUi.hole.canApply && !holePadInvalid,
    bridgeOpen: modelUi.bridge.open,
    canBridge: modelUi.bridge.canOpen,
    canApplyBridge: modelUi.bridge.canApply && !isBridgePadInvalid(pad.padState),
    filletOpen: modelUi.fillet.draft !== null,
    canApplyFillet: modelUi.fillet.canApply && !filletPadInvalid,
    canFillet: modelUi.canFillet,
    hasSelectedConstraint: step2.effectiveSelectedConstraintId !== null,
    paramValues: rt.toolSnapshot.paramValues,
    preview: rt.toolSnapshot.preview,
    ...blockedMoveFixHandlers(runtime),
    clearPad: pad.clearPad,
    cancelPad: pad.cancelPad,
    hidePadOnly: pad.hidePadOnly,
    clearConstraintSelection: step2.clearSelection,
    deleteSelectedConstraint: step2.onDeleteSelectedConstraint,
    ...overlayCommandHandlers(
      {
        ...input,
        isPartMode:
          input.uiMode !== undefined ? input.uiMode === 'part' : rt.doc.activeSketchId === null,
      },
      desktop,
    ),
    ...handlers,
  };
}
