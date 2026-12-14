// Keyboard actions and empty-canvas-tap handling for the sketch screen (split from useSketchNumberPad).
import { useEffect } from 'react';
import {
  type AppActionId,
  type ParamFieldState,
  type PreviewGeometry,
  type Tool,
  type ToolEvent,
} from '@3da/core';
import { type OpenMenuKind } from '@3da/ui';
import { type CubeFace, type LookAtSolid } from '../../features/view-cube/src/index';
import { POLYGON_TOOL_ID } from '../../features/sketch/src/polygon/manifest';
import { SPLINE_TOOL_ID } from '../../features/sketch/src/spline/manifest';
import { handleSvgOrMachineAction } from './svgMode/svgModeKeyboard';
import { ACTION_TO_TOOL_ID, type AppRuntime } from './runtime';
import { AUTO_PLANE_DRAW_TOOL_IDS } from './sketch-on-face/useAutoSketchPlane';
import type { ArtworkToolActionId } from './machine/artworkSessions';
import {
  applyClusterZoom,
  applyFitAll,
  applyLookAtSelection,
  applyOrbitStep,
  applyPanStep,
  applyRoll,
  applyStandardViewShortcut,
  applyToggleProjection,
} from './sketchViewCubeHandlers';
import { canShrinkOnEmptyTap, isSessionReadyToApply } from './sketchViewModel';
import { type PendingLeave } from './useSketchNumberPad';
import { anyPartModalOpen, handlePartToolAction } from './sketchRuntimePartActions';

type RuntimeActionHookDeps = {
  readonly runtime: AppRuntime;
  readonly activeTool: Tool | null;
  readonly hasActiveSketch: boolean;
  readonly canExtrude: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly openMenu: OpenMenuKind;
  readonly outlinerOpen: boolean;
  readonly popupCollapsed: boolean;
  readonly leaveAppPromptOpen: boolean;
  readonly pendingLeave: PendingLeave;
  readonly blockedMovePromptOpen?: boolean | undefined;
  readonly padOpen: boolean;
  readonly padVisible: boolean;
  readonly isDesktopInput: boolean;
  readonly editingDimActive: boolean;
  readonly extrudeOpen: boolean;
  readonly canApplyExtrude: boolean;
  readonly revolveOpen?: boolean | undefined;
  readonly canApplyRevolve?: boolean | undefined;
  readonly booleanOpen?: boolean | undefined;
  readonly holeOpen?: boolean | undefined;
  readonly canHole?: boolean | undefined;
  readonly canApplyHole?: boolean | undefined;
  readonly bridgeOpen?: boolean | undefined;
  readonly canBridge?: boolean | undefined;
  readonly canApplyBridge?: boolean | undefined;
  readonly filletOpen?: boolean | undefined;
  readonly canApplyFillet?: boolean | undefined;
  readonly canFillet?: boolean | undefined;
  readonly moveOpen?: boolean | undefined;
  readonly canApplyMove?: boolean | undefined;
  readonly splitOpen?: boolean | undefined;
  readonly canApplySplit?: boolean | undefined;
  readonly patternOpen?: boolean | undefined;
  readonly canApplyPattern?: boolean | undefined;
  readonly solidToolsOpen?: boolean | undefined;
  readonly artworkOpen?: boolean | undefined;
  readonly canApplyArtwork?: boolean | undefined;
  readonly traceOpen?: boolean | undefined;
  readonly canApplyTrace?: boolean | undefined;
  readonly projectImagesOpen?: boolean | undefined;
  readonly canApplyProjectImages?: boolean | undefined;
  readonly hasSelectedConstraint: boolean;
  readonly paramValues: Readonly<Record<string, ParamFieldState>>;
  readonly preview: PreviewGeometry | null;
  readonly setOpenMenu: (m: OpenMenuKind) => void;
  readonly setPopupCollapsed: (v: boolean) => void;
  readonly setLeaveAppPromptOpen: (v: boolean) => void;
  readonly setPendingLeave: (v: PendingLeave) => void;
  readonly applyBlockedMoveFix?: (() => void) | undefined;
  readonly dismissBlockedMoveFix?: (() => void) | undefined;
  readonly clearPad: () => void;
  readonly cancelPad: () => void;
  readonly hidePadOnly: () => void;
  readonly clearConstraintSelection: () => void;
  readonly deleteSelectedConstraint: () => boolean;
  readonly applyEditDimension: () => void;
  readonly cancelEditDimension: () => void;
  readonly applyExtrude: () => void;
  readonly cancelExtrude: () => void;
  readonly applyRevolve?: (() => void) | undefined;
  readonly cancelRevolve?: (() => void) | undefined;
  readonly onRevolveTap?: (() => void) | undefined;
  readonly applyBoolean?: (() => void) | undefined;
  readonly cancelBoolean?: (() => void) | undefined;
  readonly onBooleanTap?: (() => void) | undefined;
  readonly applyHole?: (() => void) | undefined;
  readonly cancelHole?: (() => void) | undefined;
  readonly onHoleTap?: (() => void) | undefined;
  readonly applyBridge?: (() => void) | undefined;
  readonly cancelBridge?: (() => void) | undefined;
  readonly onBridgeTap?: (() => void) | undefined;
  readonly applyFillet?: (() => void) | undefined;
  readonly cancelFillet?: (() => void) | undefined;
  readonly onFilletTap?: (() => void) | undefined;
  readonly onChamferTap?: (() => void) | undefined;
  readonly applyMove?: (() => void) | undefined;
  readonly cancelMove?: (() => void) | undefined;
  readonly onMoveTap?: (() => void) | undefined;
  readonly applySplit?: (() => void) | undefined;
  readonly cancelSplit?: (() => void) | undefined;
  readonly onSplitTap?: (() => void) | undefined;
  readonly applyPattern?: (() => void) | undefined;
  readonly cancelPattern?: (() => void) | undefined;
  readonly onPatternTap?: (() => void) | undefined;
  readonly applySolidTools?: (() => void) | undefined;
  readonly cancelSolidTools?: (() => void) | undefined;
  readonly applyArtwork?: (() => void) | undefined;
  readonly cancelArtwork?: (() => boolean) | undefined;
  readonly onOpenArtworkTool?: ((action: ArtworkToolActionId) => void) | undefined;
  readonly applyTrace?: (() => void) | undefined;
  readonly cancelTrace?: (() => boolean) | undefined;
  readonly onOpenTrace?: (() => void) | undefined;
  readonly onOpenSvgExtrude?: (() => void) | undefined;
  readonly onEnterSvgModeWith?: ((fn: () => void) => void) | undefined;
  readonly applyProjectImages?: (() => boolean) | undefined;
  readonly cancelProjectImages?: (() => boolean) | undefined;
  readonly requestLeaveOrSwitch: (toolId: string | null) => void;
  readonly handleApply: () => void;
  readonly handleCancel: () => void;
  readonly handleUndo: () => void;
  readonly handleRedo: () => void;
  readonly onCloseOutliner: () => void;
  readonly onExportProject?: (() => void) | undefined;
  readonly onExtrudeTap?: (() => void) | undefined;
  readonly solids?: readonly LookAtSolid[] | undefined;
  readonly showToast?: ((text: string, tone?: 'success' | 'warn') => void) | undefined;
  readonly onOpenCommandSearch: () => void;
  readonly machineExportOpen?: boolean | undefined;
  readonly onOpenMachineExport?: (() => void) | undefined;
  readonly onCloseMachineExport?: (() => void) | undefined;
  readonly onMeasure: () => void;
  readonly onConstruct: () => void;
  readonly onSketchOnFace?: ((opts?: { readonly silentIfNone?: boolean }) => boolean) | undefined;
  readonly onStartSketchAnywhereTool?: ((toolId: string) => void) | undefined;
  readonly onCreate3DSketch?: (() => void) | undefined;
  readonly onStartChangePlane?: (() => void) | undefined;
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
  readonly onDesktopAction: (action: AppActionId) => boolean;
  readonly onAuxTap: (event: ToolEvent) => boolean;
  readonly onCancelAux: () => boolean;
};

function handleEscapeAction(deps: RuntimeActionHookDeps): boolean {
  if (deps.leaveAppPromptOpen) deps.setLeaveAppPromptOpen(false);
  else if (deps.pendingLeave !== null) deps.setPendingLeave(null);
  else if (deps.blockedMovePromptOpen) deps.dismissBlockedMoveFix?.();
  else if (deps.padVisible && deps.isDesktopInput) deps.hidePadOnly();
  else if (deps.padOpen) deps.cancelPad();
  else if (deps.editingDimActive) deps.cancelEditDimension();
  else if (deps.extrudeOpen) deps.cancelExtrude();
  else if (deps.revolveOpen) deps.cancelRevolve?.();
  else if (deps.booleanOpen) deps.cancelBoolean?.();
  else if (deps.splitOpen) deps.cancelSplit?.();
  else if (deps.patternOpen) deps.cancelPattern?.();
  else if (deps.solidToolsOpen) deps.cancelSolidTools?.();
  else if (deps.holeOpen) deps.cancelHole?.();
  else if (deps.bridgeOpen) deps.cancelBridge?.();
  else if (deps.filletOpen) deps.cancelFillet?.();
  else if (deps.moveOpen) deps.cancelMove?.();
  else if (deps.artworkOpen) deps.cancelArtwork?.();
  else if (deps.traceOpen) deps.cancelTrace?.();
  else if (deps.projectImagesOpen) deps.cancelProjectImages?.();
  else if (deps.machineExportOpen) deps.onCloseMachineExport?.();
  else if (deps.paramAddonOpen) deps.cancelParamAddon?.();
  else if (deps.constructOpen) deps.cancelConstruct?.();
  else if (deps.hasSelectedConstraint) deps.clearConstraintSelection();
  else if (deps.openMenu !== 'none') deps.setOpenMenu('none');
  else if (deps.onCancelAux()) return true;
  else if (deps.outlinerOpen) deps.onCloseOutliner();
  else if (deps.activeTool !== null) deps.requestLeaveOrSwitch(null);
  else return false;
  return true;
}

const STANDARD_VIEW_ACTIONS: Partial<Record<AppActionId, CubeFace>> = {
  'view.front': 'front',
  'view.back': 'back',
  'view.right': 'right',
  'view.left': 'left',
  'view.top': 'top',
  'view.bottom': 'bottom',
};

const DISCRETE_VIEW_STEPS: Partial<Record<AppActionId, (deps: RuntimeActionHookDeps) => void>> = {
  'view.toggleProjection': (d) => {
    applyToggleProjection(d.runtime);
  },
  'view.zoomIn': (d) => {
    applyClusterZoom(d.runtime, false);
  },
  'view.zoomOut': (d) => {
    applyClusterZoom(d.runtime, true);
  },
  'view.fitAll': (d) => {
    applyFitAll(d.runtime, d.solids);
  },
  'view.orbitUp': (d) => {
    applyOrbitStep(d.runtime, 0, -1, 15);
  },
  'view.orbitDown': (d) => {
    applyOrbitStep(d.runtime, 0, 1, 15);
  },
  'view.orbitLeft': (d) => {
    applyOrbitStep(d.runtime, -1, 0, 15);
  },
  'view.orbitRight': (d) => {
    applyOrbitStep(d.runtime, 1, 0, 15);
  },
  'view.orbitOpposite': (d) => {
    applyOrbitStep(d.runtime, 1, 0, 180);
  },
  'view.panUp': (d) => {
    applyPanStep(d.runtime, 0, 1);
  },
  'view.panDown': (d) => {
    applyPanStep(d.runtime, 0, -1);
  },
  'view.panLeft': (d) => {
    applyPanStep(d.runtime, 1, 0);
  },
  'view.panRight': (d) => {
    applyPanStep(d.runtime, -1, 0);
  },
  'view.rollCcw': (d) => {
    applyRoll(d.runtime, -1);
  },
  'view.rollCw': (d) => {
    applyRoll(d.runtime, 1);
  },
  'view.frameSelected': (d) => {
    applyLookAtSelection(d.runtime, {
      solids: d.solids ?? [],
      selectedSolids: [],
      selectedPointId: d.runtime.idleNodeController.getSnapshot().selectedPointId,
      outlinerSelectedNodeId: null,
    });
  },
};

function handleViewKeyboardAction(deps: RuntimeActionHookDeps, action: AppActionId): boolean {
  const face = STANDARD_VIEW_ACTIONS[action];
  if (face) {
    applyStandardViewShortcut(deps.runtime, face);
    return true;
  }
  const fn = DISCRETE_VIEW_STEPS[action];
  if (!fn) return false;
  fn(deps);
  return true;
}

function handleSessionApplyAction(deps: RuntimeActionHookDeps): boolean {
  if (deps.blockedMovePromptOpen) {
    deps.applyBlockedMoveFix?.();
    return true;
  }
  if (deps.editingDimActive) {
    deps.applyEditDimension();
    return true;
  }
  if (deps.extrudeOpen) {
    if (!deps.canApplyExtrude) return false;
    deps.applyExtrude();
    return true;
  }
  if (deps.revolveOpen) {
    if (!deps.canApplyRevolve) return false;
    deps.applyRevolve?.();
    return true;
  }
  if (deps.booleanOpen) {
    deps.applyBoolean?.();
    return true;
  }
  if (deps.splitOpen) {
    if (deps.canApplySplit === false) return false;
    deps.applySplit?.();
    return true;
  }
  if (deps.patternOpen) {
    if (deps.canApplyPattern === false) return false;
    deps.applyPattern?.();
    return true;
  }
  if (deps.solidToolsOpen) {
    deps.applySolidTools?.();
    return true;
  }
  const tryApply = (can: boolean | undefined, fn: (() => void) | undefined): boolean => {
    if (!can) return false;
    fn?.();
    return true;
  };
  if (deps.holeOpen) return tryApply(deps.canApplyHole, deps.applyHole);
  if (deps.bridgeOpen) return tryApply(deps.canApplyBridge, deps.applyBridge);
  if (deps.filletOpen) return tryApply(deps.canApplyFillet, deps.applyFillet);
  if (deps.moveOpen) return tryApply(deps.canApplyMove !== false, deps.applyMove);
  if (deps.artworkOpen) return tryApply(deps.canApplyArtwork, deps.applyArtwork);
  if (deps.traceOpen) return tryApply(deps.canApplyTrace, deps.applyTrace);
  if (deps.projectImagesOpen) return tryApply(deps.canApplyProjectImages, deps.applyProjectImages);
  if (
    !deps.activeTool ||
    !isSessionReadyToApply(deps.activeTool.id, deps.paramValues, deps.preview)
  ) {
    return false;
  }
  deps.handleApply();
  return true;
}

function handleSessionCancelAction(deps: RuntimeActionHookDeps): boolean {
  if (deps.editingDimActive) deps.cancelEditDimension();
  else if (deps.extrudeOpen) deps.cancelExtrude();
  else if (deps.revolveOpen) deps.cancelRevolve?.();
  else if (deps.booleanOpen) deps.cancelBoolean?.();
  else if (deps.splitOpen) deps.cancelSplit?.();
  else if (deps.patternOpen) deps.cancelPattern?.();
  else if (deps.solidToolsOpen) deps.cancelSolidTools?.();
  else if (deps.holeOpen) deps.cancelHole?.();
  else if (deps.bridgeOpen) deps.cancelBridge?.();
  else if (deps.filletOpen) deps.cancelFillet?.();
  else if (deps.moveOpen) deps.cancelMove?.();
  else if (deps.artworkOpen) deps.cancelArtwork?.();
  else if (deps.traceOpen) deps.cancelTrace?.();
  else if (deps.projectImagesOpen) deps.cancelProjectImages?.();
  else if (deps.paramAddonOpen) deps.cancelParamAddon?.();
  else if (deps.constructOpen) deps.cancelConstruct?.();
  else if (deps.activeTool !== null) deps.handleCancel();
  else return false;
  return true;
}

function handleSessionKeyboardAction(deps: RuntimeActionHookDeps, action: AppActionId): boolean {
  if (action === 'session.apply') return handleSessionApplyAction(deps);
  if (action === 'session.cancel') return handleSessionCancelAction(deps);
  return false;
}

function dispatchMappedSketchTool(deps: RuntimeActionHookDeps, toolId: string): boolean {
  deps.dismissBlockedMoveFix?.();
  deps.cancelEditDimension();
  deps.clearConstraintSelection();
  deps.requestLeaveOrSwitch(toolId);
  return true;
}

function handleToolAction(deps: RuntimeActionHookDeps, action: AppActionId): boolean | null {
  if (action === 'sketch.changePlane') {
    if (!deps.hasActiveSketch) return false;
    deps.onStartChangePlane?.();
    return true;
  }
  if (action === 'sketch.new3d' && !anyPartModalOpen(deps)) {
    deps.onCreate3DSketch?.();
    return true;
  }
  if (action === 'sketch.newOnFace' && !anyPartModalOpen(deps)) {
    if (deps.hasActiveSketch) return dispatchMappedSketchTool(deps, SPLINE_TOOL_ID);
    if (deps.onSketchOnFace?.({ silentIfNone: true })) return true;
    deps.onStartSketchAnywhereTool?.(SPLINE_TOOL_ID);
    return true;
  }
  const mapped = ACTION_TO_TOOL_ID[action];
  if (mapped) {
    if (!deps.hasActiveSketch) {
      if (AUTO_PLANE_DRAW_TOOL_IDS.has(mapped) && !anyPartModalOpen(deps)) {
        deps.onStartSketchAnywhereTool?.(mapped);
        return true;
      }
      return false;
    }
    return dispatchMappedSketchTool(deps, mapped);
  }
  return handlePartToolAction(deps, action) ? true : null;
}

function handleRuntimeKeyboardAction(deps: RuntimeActionHookDeps, action: AppActionId): boolean {
  if (action === 'tool.leave') return handleEscapeAction(deps);
  if (action === 'edit.undo') {
    if (!deps.canUndo) return false;
    deps.dismissBlockedMoveFix?.();
    deps.handleUndo();
    return true;
  }
  if (action === 'edit.redo') {
    if (!deps.canRedo) return false;
    deps.dismissBlockedMoveFix?.();
    deps.handleRedo();
    return true;
  }
  if (deps.padOpen) return false;
  if (action === 'command.search') {
    deps.onOpenCommandSearch();
    return true;
  }
  const svgHandled = handleSvgOrMachineAction(deps, action);
  if (svgHandled !== null) return svgHandled;
  if (action === 'tool.measure') {
    deps.onMeasure();
    return true;
  }
  if (action === 'tool.construct') {
    deps.onConstruct();
    return true;
  }
  if (action !== 'edit.delete' && deps.onDesktopAction(action)) return true;
  if (handleViewKeyboardAction(deps, action)) return true;
  const toolResult = handleToolAction(deps, action);
  if (toolResult !== null) return toolResult;
  if (action === 'project.export') {
    if (!deps.onExportProject) return false;
    deps.onExportProject();
    return true;
  }
  if (action === 'session.apply' || action === 'session.cancel') {
    return handleSessionKeyboardAction(deps, action);
  }
  if (action === 'edit.delete') {
    if (deps.onDesktopAction(action)) return true;
    return deps.deleteSelectedConstraint() || deps.runtime.deleteSelectedIdleNode();
  }
  return false;
}

/** Connects keyboard actions and empty-canvas-tap popup shrinking to the runtime. */
function usePolygonArrowKeys(deps: RuntimeActionHookDeps): void {
  const active = deps.activeTool?.id === POLYGON_TOOL_ID;
  const openMenu = deps.openMenu;
  const sides = deps.paramValues.sides?.value;
  const runtime = deps.runtime;
  const clearPad = deps.clearPad;

  useEffect(() => {
    if (!active || openMenu !== 'none') return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('[role="menu"], select, textarea')) return;
      const current = typeof sides === 'number' && Number.isFinite(sides) ? Math.round(sides) : 6;
      const next = Math.min(64, Math.max(3, current + (event.key === 'ArrowUp' ? 1 : -1)));
      event.preventDefault();
      if (next !== current) {
        if (target?.getAttribute('data-dialog-field-key') === 'sides') {
          clearPad();
        }
        runtime.toolManager.setParam('sides', next);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [active, openMenu, sides, runtime, clearPad]);
}

export function useRuntimeActionHooks(deps: RuntimeActionHookDeps): void {
  usePolygonArrowKeys(deps);
  useEffect(() => {
    deps.runtime.setActionHandler((action) => handleRuntimeKeyboardAction(deps, action));
    return () => {
      deps.runtime.setActionHandler(null);
    };
  }, [deps]);

  useEffect(() => {
    deps.runtime.setTapInterceptor((event) => {
      if (deps.onAuxTap(event)) return true;
      if (deps.hasSelectedConstraint) {
        deps.clearConstraintSelection();
      }
      if (deps.openMenu !== 'none') {
        deps.setOpenMenu('none');
        return true;
      }
      if (
        deps.activeTool &&
        deps.activeTool.rail.group !== 'hidden' &&
        !deps.popupCollapsed &&
        canShrinkOnEmptyTap(deps.activeTool.id, deps.paramValues, deps.preview)
      ) {
        deps.clearPad();
        deps.setPopupCollapsed(true);
        deps.showToast?.(`Dialog shrank · ${deps.activeTool.label} stays on`);
        return true;
      }
      return false;
    });
    return () => {
      deps.runtime.setTapInterceptor(null);
    };
  }, [deps]);
}
