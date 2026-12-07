import type { ReactNode } from 'react';
import type { ModeId, Tool } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type {
  BottomTabItem,
  CanvasContextActions,
  RailToolItem,
  SketchLayersSectionProps,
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
import { formatViewLabel } from '../../features/view-cube/src/index';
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
import { resolveCanvasCursor, type buildSketchViewportModel } from './sketchViewModel';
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
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly ui: ScreenUiWiring;
  readonly vm: ReturnType<typeof buildSketchViewportModel>;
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
  readonly onChangeSizeScale: (scale: number) => void;
  readonly onChangeSnapStrengthPx: (px: number) => void;
  readonly onChangeMenuTransparency: (percent: number) => void;
  readonly onSelectIdle: () => void;
  readonly onSelectMode?: ((id: ModeId) => void) | undefined;
  readonly onSelectModeSketch: () => void;
  readonly onSelectModePart: () => void;
  readonly onSelectBottomTab: (tab: BottomTabItem) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly extrudeOpen: boolean;
  readonly sketchOnFaceContext?: CanvasContextActions['sketchOnFace'] | undefined;
  readonly selectOtherContext?: CanvasContextActions['selectOther'] | undefined;
  readonly sketchLayers?: SketchLayersSectionProps | undefined;
};

function canvasContextBindings(
  deps: AssembleSketchScreenDeps,
  desktop: DesktopEditContext,
  ui: AssembleSketchScreenDeps['ui'],
  chrome: AssembleSketchScreenDeps['chrome'],
): Pick<SketchScreenProps, 'onCanvasContextMenu' | 'cursorReadout' | 'contextActions'> {
  return {
    onCanvasContextMenu: (pos, coarse = false) => {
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
      selectOther: deps.selectOtherContext,
      breakLink: buildBreakLinkAction(desktop),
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
    onSpline:
      deps.uiMode === 'sketch'
        ? () => {
            deps.ui.handlers.requestLeaveOrSwitch(SPLINE_TOOL_ID);
          }
        : undefined,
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
    viewport: rt.viewport,
    projectName: rt.doc.name,
    contextName: resolveActiveContextName(rt.doc, deps.uiMode, vm.sketchName),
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
    ...canvasContextBindings(deps, desktop, ui, chrome),
    hint: vm.hint,
    toast: deps.toast,
    buttonHint: ui.buttonHint,
    onButtonHint: ui.setButtonHint,
    openMenu: ui.openMenu,
    constraintIconsVisible: deps.step2.effectiveConstraintIconsVisible,
    constraintIconsForcedOn: deps.step2.constraintIconsForcedOn,
    leftTools: deps.leftTools,
    shapesItems: buildShapesItems(deps),
    partActions: buildPartRailActions({}),
    bottomTabs: deps.bottomTabs,
    showSketchDimensions: deps.showSketchDimensions,
    sizeScale: deps.sizeScale,
    snapStrengthPx: deps.snapStrengthPx,
    menuTransparency: deps.menuTransparency,
    onChangeSizeScale: deps.onChangeSizeScale,
    onChangeSnapStrengthPx: deps.onChangeSnapStrengthPx,
    onChangeMenuTransparency: deps.onChangeMenuTransparency,
    canUndo: rt.history.sessionCanUndo || rt.history.canUndo,
    canRedo: rt.history.sessionCanRedo || rt.history.canRedo,
    canExtrude: vm.hasExtrudableGeometry,
    snapSettings: rt.snapSettings,
    scene: vm.scene,
    overlays: vm.overlays,
    canvasUnderlay: chrome.canvasUnderlay,
    viewChrome: chrome.viewChrome,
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
      if (ui.popupCollapsed) {
        ui.setPopupCollapsed(false);
      }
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
