import { createElement, type ReactNode } from 'react';
import {
  isFeatureEnabled,
  setDisplayUnitCommand,
  type CameraState,
  type ModeId,
  type NodeId,
  type Tool,
  type WorkspaceNavigation,
} from '@3da/core';
import { LiveSketchSceneSlot } from './camera/LiveSketchSceneSlot';
import { createOverlayProjector } from './overlayProjector';
import { getActivePlaneFrame } from './sketchProjection';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type {
  BottomTabItem,
  CanvasContextActions,
  RailToolItem,
  SelectionFilterState,
  SketchLayersSectionProps,
  SketchPlaneMenuState,
  SketchScreenProps,
} from '@3da/ui';
import {
  buildBreakLinkAction,
  classifyContextTarget,
  clipboardHasItems,
  copyDesktopSelection,
  deleteDesktopSelection,
  duplicateDesktopSelection,
  hideDesktopSelection,
  pasteDesktopClipboard,
  promptDesktopMove,
  toggleDesktopGrid,
  toggleDesktopSnap,
  type DesktopEditContext,
} from './desktopActions';
import { ELLIPSE_TOOL_ID } from '../../features/sketch/src/ellipse/manifest';
import { MIRROR_TOOL_ID } from '../../features/sketch/src/mirror/manifest';
import { POLYGON_TOOL_ID } from '../../features/sketch/src/polygon/manifest';
import { SPLINE_TOOL_ID } from '../../features/sketch/src/spline/manifest';
import { TRIM_TOOL_ID } from '../../features/sketch/src/trim/manifest';
import { buildPartRailActions } from './manifest';
import { enabledModeOptions } from './modes/registry';
import type { AppRuntime } from './runtime';
import {
  buildPanelAndDialogProps,
  resolveActiveContextName,
  type buildRailAndMenuCallbacks,
  type useRuntimeSubscriptions,
  type useToastNotifier,
  type useUiOverlayState,
  type SketchToolHandlers,
} from './sketchControllerHelpers';
import { formatViewLabel } from '../../features/view-cube/src/index';
import type { buildSketchViewportModel } from './sketchViewModel';
import { resolveCanvasCursor } from './sketchViewModel';
import type { useViewportModelFor } from './sketchControllerWiring';
import type { useRailAndViewChrome } from './useSketchViewChrome';
import type { useNumberPadControls } from './useSketchNumberPad';
import type { useStep2Controller } from './useStep2Controller';
import type { useBackNavigation } from '@3da/ui';

export type ScreenUiWiring = ReturnType<typeof useUiOverlayState> & {
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly handlers: SketchToolHandlers;
  readonly backNav: ReturnType<typeof useBackNavigation>;
};

export type AssembleSketchScreenDeps = {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly toast: ReturnType<typeof useToastNotifier>['toast'];
  readonly clearToast?: (() => void) | undefined;
  readonly openSketchById?: ((sketchId: NodeId) => void) | undefined;
  readonly sendSketchOpen?: boolean | undefined;
  readonly onOpenSendSketch?: (() => void) | undefined;
  readonly outlinerSelectedSketchId?: NodeId | null | undefined;
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly ui: ScreenUiWiring;
  readonly vm: ReturnType<typeof useViewportModelFor> | ReturnType<typeof buildSketchViewportModel>;
  readonly visibleToolLabel: string | null;
  readonly leftTools: readonly RailToolItem[];
  readonly railCallbacks: ReturnType<typeof buildRailAndMenuCallbacks>;
  readonly chrome: ReturnType<typeof useRailAndViewChrome>;
  readonly uiMode: ModeId;
  readonly bottomTabs: readonly BottomTabItem[];
  readonly showSketchDimensions: boolean;
  readonly sizeScale: number;
  readonly snapStrengthPx: number;
  readonly menuTransparency: number;
  readonly navigationPrefs?: WorkspaceNavigation | undefined;
  readonly onChangeSizeScale: (scale: number) => void;
  readonly onChangeSnapStrengthPx: (px: number) => void;
  readonly onChangeMenuTransparency: (percent: number) => void;
  readonly onChangeNavigationPrefs?: ((next: WorkspaceNavigation) => void) | undefined;
  readonly onSelectIdle: () => void;
  readonly onSelectMode?: ((id: ModeId) => void) | undefined;
  readonly onSelectModeSketch: () => void;
  readonly onSelectModePart: () => void;
  readonly onSelectBottomTab: (tab: BottomTabItem) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly selectionFilters?: SelectionFilterState | undefined;
  readonly extrudeOpen: boolean;
  readonly sketchOnFaceContext?: CanvasContextActions['sketchOnFace'] | undefined;
  readonly onStartChangePlane?: (() => void) | undefined;
  readonly sketchPlaneMenu?: SketchPlaneMenuState | undefined;
  readonly selectOtherContext?: CanvasContextActions['selectOther'] | undefined;
  readonly sketchLayers?: SketchLayersSectionProps | undefined;
};

function findEditableSketchId(deps: AssembleSketchScreenDeps): NodeId | null {
  const doc = deps.rt.doc;
  if (
    deps.outlinerSelectedSketchId &&
    doc.nodes[deps.outlinerSelectedSketchId]?.kind === 'sketch'
  ) {
    return deps.outlinerSelectedSketchId;
  }
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return null;
  for (let i = comp.childIds.length - 1; i >= 0; i -= 1) {
    const id = comp.childIds[i];
    if (id !== undefined && doc.nodes[id]?.kind === 'sketch') return id;
  }
  return null;
}

function canvasContextBindings(
  deps: AssembleSketchScreenDeps,
  desktop: DesktopEditContext,
  ui: AssembleSketchScreenDeps['ui'],
  chrome: AssembleSketchScreenDeps['chrome'],
): Pick<SketchScreenProps, 'onCanvasContextMenu' | 'cursorReadout' | 'contextActions'> {
  const editableSketchId =
    deps.uiMode === 'sketch' && deps.rt.doc.activeSketchId === null
      ? findEditableSketchId(deps)
      : null;
  return {
    onCanvasContextMenu: (pos, coarse = false) => {
      deps.clearToast?.();
      deps.runtime.idleNodeController.dismissPendingBlockedFix();
      ui.setButtonHint(null);
      deps.step2.clearSelection();
      ui.setContextTarget(classifyContextTarget(desktop, pos));
      ui.setContextMenuPos(coarse ? { ...pos, coarse: true } : pos);
      ui.setOpenMenu('canvas-context');
    },
    cursorReadout: chrome.cursorReadout,
    contextActions: {
      target: ui.contextTarget,
      canPaste: clipboardHasItems(deps.runtime.store),
      onMove: () => {
        promptDesktopMove(desktop);
      },
      onDuplicate: () => {
        duplicateDesktopSelection(desktop);
      },
      onCopy: () => {
        copyDesktopSelection(desktop);
      },
      onPaste: () => {
        pasteDesktopClipboard(desktop);
      },
      onConstruct: () => {
        desktop.onConstruct();
      },
      onHide: () => {
        hideDesktopSelection(desktop);
      },
      onDelete: () => {
        deleteDesktopSelection(desktop);
      },
      onToggleGrid: () => {
        toggleDesktopGrid(deps.runtime);
      },
      onToggleSnap: () => {
        toggleDesktopSnap(deps.runtime);
      },
      sketchOnFace: deps.sketchOnFaceContext,
      changePlane:
        deps.uiMode === 'sketch' && deps.rt.doc.activeSketchId !== null && deps.onStartChangePlane
          ? {
              onChangePlane: deps.onStartChangePlane,
            }
          : undefined,
      selectOther: deps.selectOtherContext,
      breakLink: buildBreakLinkAction(desktop),
      sendSketch:
        deps.uiMode === 'sketch' &&
        deps.rt.doc.activeSketchId !== null &&
        deps.rt.sketchSelection.entityIds.length > 0 &&
        deps.onOpenSendSketch
          ? { onSendSketch: deps.onOpenSendSketch }
          : undefined,
      editSketch:
        editableSketchId && deps.openSketchById
          ? {
              label: 'Edit sketch',
              onEditSketch: () => {
                deps.openSketchById?.(editableSketchId);
              },
            }
          : undefined,
    },
  };
}

function desktopContext(deps: AssembleSketchScreenDeps): DesktopEditContext {
  return {
    runtime: deps.runtime,
    sketchOpen: deps.rt.doc.activeSketchId !== null && !deps.extrudeOpen,
    toolBusy: deps.rt.toolSnapshot.activeToolId !== null,
    solids: deps.solids,
    selectedSolids: deps.selectedSolids,
    setSelectedSolids: (next) => {
      deps.setSelectedSolids(() => next);
    },
    selectionFilters: deps.selectionFilters,
    showToast: deps.showToast,
    setOpenMenu: deps.ui.setOpenMenu,
    onConstruct: deps.railCallbacks.onConstruct ?? (() => undefined),
  };
}

function buildShapesItems(deps: AssembleSketchScreenDeps) {
  if (deps.uiMode !== 'sketch') return undefined;
  return [
    {
      id: POLYGON_TOOL_ID,
      label: 'Polygon',
      icon: 'polygon' as const,
      testId: 'shapes-polygon',
      active: deps.rt.toolSnapshot.activeToolId === POLYGON_TOOL_ID,
      onChoose: () => {
        deps.ui.handlers.requestLeaveOrSwitch(POLYGON_TOOL_ID);
      },
    },
    {
      id: ELLIPSE_TOOL_ID,
      label: 'Ellipse',
      icon: 'ellipse' as const,
      testId: 'shapes-ellipse',
      active: deps.rt.toolSnapshot.activeToolId === ELLIPSE_TOOL_ID,
      onChoose: () => {
        deps.ui.handlers.requestLeaveOrSwitch(ELLIPSE_TOOL_ID);
      },
    },
    {
      id: SPLINE_TOOL_ID,
      label: 'Spline',
      icon: 'spline' as const,
      shortcut: 'S',
      testId: 'shapes-spline',
      active: deps.rt.toolSnapshot.activeToolId === SPLINE_TOOL_ID,
      onChoose: () => {
        deps.ui.handlers.requestLeaveOrSwitch(SPLINE_TOOL_ID);
      },
    },
  ];
}

function buildModifyRailProps(deps: AssembleSketchScreenDeps) {
  const splineActive = deps.rt.toolSnapshot.activeToolId === SPLINE_TOOL_ID;
  const ellipseActive = deps.rt.toolSnapshot.activeToolId === ELLIPSE_TOOL_ID;
  return {
    trimOpen: deps.rt.toolSnapshot.activeToolId === TRIM_TOOL_ID,
    onOpenTrim: () => {
      deps.ui.handlers.requestLeaveOrSwitch(TRIM_TOOL_ID);
    },
    mirrorOpen: deps.rt.toolSnapshot.activeToolId === MIRROR_TOOL_ID,
    onOpenMirror: () => {
      deps.ui.handlers.requestLeaveOrSwitch(MIRROR_TOOL_ID);
    },
    splineActive,
    splineHint: splineActive ? deps.rt.toolSnapshot.preview?.label : undefined,
    ellipseHint: ellipseActive ? deps.rt.toolSnapshot.preview?.label : undefined,
    sendSketchOpen: deps.sendSketchOpen,
    onOpenSendSketch: deps.uiMode === 'sketch' ? deps.onOpenSendSketch : undefined,
    onSpline:
      deps.uiMode === 'sketch'
        ? () => {
            deps.ui.handlers.requestLeaveOrSwitch(SPLINE_TOOL_ID);
          }
        : undefined,
  };
}

function buildBaseViewportFields(deps: AssembleSketchScreenDeps) {
  const { rt, ui, vm, chrome } = deps;
  return {
    viewport: rt.viewport,
    projectName: rt.doc.name,
    contextName: resolveActiveContextName(rt.doc, deps.uiMode, vm.sketchName),
    activeComponentName: resolveActiveContextName(rt.doc, 'part', vm.sketchName),
    uiMode: deps.uiMode,
    modes: enabledModeOptions(),
    viewLabel: formatViewLabel(rt.camera),
    viewMode: chrome.viewMode,
    lockedFace: rt.lockedFace,
    activeToolId: rt.toolSnapshot.activeToolId,
    activeToolLabel: deps.visibleToolLabel,
    popupCollapsed: ui.popupCollapsed,
    onExpandPopup: () => {
      ui.setPopupCollapsed(false);
    },
    canvasCursor: resolveCanvasCursor(rt.toolSnapshot.activeToolId, rt.idleNode),
    onPointerDevice: deps.runtime.setLastInputDevice,
    dragBlocked: Boolean(rt.idleNode.dragState?.blocked),
    dragBlockerIds: rt.idleNode.dragState?.blockerIds ?? [],
    contextMenuPos: ui.contextMenuPos,
  };
}

function buildImperativeCanvasProps(deps: AssembleSketchScreenDeps) {
  const { rt, vm, chrome } = deps;
  if (!isFeatureEnabled('imperativeCameraOverlays') || !('sceneParams' in vm)) {
    return {};
  }
  return {
    imperativeViewLabel: { host: deps.runtime.imperativeCamera, formatLabel: formatViewLabel },
    imperativeCanvasOverlays: {
      host: deps.runtime.imperativeCamera,
      projectAnchor: (ptMm: { readonly x: number; readonly y: number }, cam: CameraState) =>
        createOverlayProjector({
          viewport: rt.viewport,
          camera: cam,
          planeFrame: getActivePlaneFrame(deps.runtime.store.getDocument()),
        }).projectAnchor(ptMm),
    },
    liveSketchSceneSlot: createElement(LiveSketchSceneSlot, {
      runtime: deps.runtime,
      viewMode: chrome.viewMode,
      uiMode: deps.uiMode,
      nodeSizeScale: deps.sizeScale,
      baseScene: vm.scene,
      openEndBadges: vm.overlays.openEndBadges,
      params: vm.sceneParams,
    }),
  };
}

/** Assembles the flat props object consumed by SketchScreen and composeModelScreenProps. */
export function assembleSketchScreenProps(
  deps: AssembleSketchScreenDeps,
): Omit<
  SketchScreenProps,
  'canvasRef' | 'updatePrompt' | 'recoveryPrompt' | 'storageFullBanner' | 'extraChildren'
> & { readonly viewChrome: ReactNode } {
  const { rt, ui, vm, chrome } = deps;
  const desktop = desktopContext(deps);
  return {
    ...buildBaseViewportFields(deps),
    ...canvasContextBindings(deps, desktop, ui, chrome),
    cursorReadoutSlot: chrome.cursorReadoutSlot,
    hint: vm.hint,
    toast: deps.toast,
    buttonHint: ui.buttonHint,
    onButtonHint: ui.setButtonHint,
    openMenu: ui.openMenu,
    constraintIconsVisible: deps.step2.effectiveConstraintIconsVisible,
    constraintIconsForcedOn: deps.step2.constraintIconsForcedOn,
    leftTools: deps.leftTools,
    sketchPlaneMenu: deps.sketchPlaneMenu,
    shapesItems: buildShapesItems(deps),
    partActions: buildPartRailActions({}),
    bottomTabs: deps.bottomTabs,
    showSketchDimensions: deps.showSketchDimensions,
    sizeScale: deps.sizeScale,
    snapStrengthPx: deps.snapStrengthPx,
    menuTransparency: deps.menuTransparency,
    navigationPrefs: deps.navigationPrefs,
    onChangeSizeScale: deps.onChangeSizeScale,
    onChangeSnapStrengthPx: deps.onChangeSnapStrengthPx,
    onChangeMenuTransparency: deps.onChangeMenuTransparency,
    onChangeNavigationPrefs: deps.onChangeNavigationPrefs,
    selectToolKind: ui.selectToolKind,
    selectModifierOp: ui.selectModifierOp,
    onChangeSelectToolKind: ui.setSelectToolKind,
    onChangeSelectModifierOp: ui.setSelectModifierOp,
    displayUnit: rt.doc.units.displayUnit,
    displayPrecision: rt.doc.units.precision,
    onToggleUnits: () => {
      const unit = deps.runtime.store.getDocument().units.displayUnit;
      deps.runtime.store.dispatch(setDisplayUnitCommand(unit === 'mm' ? 'in' : 'mm'));
    },
    canUndo: rt.history.sessionCanUndo || rt.history.canUndo,
    canRedo: rt.history.sessionCanRedo || rt.history.canRedo,
    nextUndoLabel: rt.history.sessionCanUndo ? null : rt.history.nextUndoLabel,
    nextRedoLabel: rt.history.sessionCanRedo ? null : rt.history.nextRedoLabel,
    canExtrude: vm.hasExtrudableGeometry,
    snapSettings: rt.snapSettings,
    scene: vm.scene,
    overlays: vm.overlays,
    ...buildImperativeCanvasProps(deps),
    canvasUnderlay: chrome.canvasUnderlay,
    viewChrome: chrome.viewChrome,
    a11ySelectionCount: chrome.a11ySelectionCount,
    ...buildPanelAndDialogProps({
      runtime: deps.runtime,
      rt,
      activeTool: deps.activeTool,
      numericFieldKeys: deps.numericFieldKeys,
      step2: deps.step2,
      ...ui,
    }),
    ...deps.railCallbacks,
    ...buildModifyRailProps(deps),
    onOpenCanvasField: (key: string) => {
      deps.clearToast?.();
      if (ui.popupCollapsed) ui.setPopupCollapsed(false);
      ui.pad.openField(key);
    },
    onSelectIdle: deps.onSelectIdle,
    onSelectMode: deps.onSelectMode,
    onSelectModeSketch: deps.onSelectModeSketch,
    onSelectModePart: deps.onSelectModePart,
    onSelectBottomTab: deps.onSelectBottomTab,
    onToggleOutliner: () => undefined,
    sketchLayers: deps.sketchLayers,
  };
}
