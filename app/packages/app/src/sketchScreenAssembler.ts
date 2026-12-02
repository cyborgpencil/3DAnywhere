import type { ReactNode } from 'react';
import type { Tool } from '@3da/core';
import type { BottomTabItem, RailToolItem, SketchScreenProps } from '@3da/ui';
import { formatViewLabel } from '../../features/view-cube/src/index';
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
  readonly uiMode: 'sketch' | 'part';
  readonly bottomTabs: readonly BottomTabItem[];
  readonly showSketchDimensions: boolean;
  readonly sizeScale: number;
  readonly snapStrengthPx: number;
  readonly onChangeSizeScale: (scale: number) => void;
  readonly onChangeSnapStrengthPx: (px: number) => void;
  readonly onSelectIdle: () => void;
  readonly onSelectModeSketch: () => void;
  readonly onSelectModePart: () => void;
  readonly onSelectBottomTab: (tab: BottomTabItem) => void;
};

/** Assembles the flat props object consumed by SketchScreen and composeModelScreenProps. */
export function assembleSketchScreenProps(
  deps: AssembleSketchScreenDeps,
): Omit<
  SketchScreenProps,
  'canvasRef' | 'updatePrompt' | 'recoveryPrompt' | 'storageFullBanner' | 'extraChildren'
> & { readonly viewChrome: ReactNode } {
  const { rt, ui, vm, chrome } = deps;
  return {
    viewport: rt.viewport,
    projectName: rt.doc.name,
    contextName: resolveActiveContextName(rt.doc, deps.uiMode, vm.sketchName),
    uiMode: deps.uiMode,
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
    onCanvasContextMenu: (pos) => {
      deps.runtime.idleNodeController.dismissPendingBlockedFix();
      ui.setButtonHint(null);
      deps.step2.clearSelection();
      ui.setContextMenuPos(pos);
      ui.setOpenMenu('canvas-context');
    },
    hint: vm.hint,
    toast: deps.toast,
    buttonHint: ui.buttonHint,
    onButtonHint: ui.setButtonHint,
    openMenu: ui.openMenu,
    constraintIconsVisible: deps.step2.effectiveConstraintIconsVisible,
    constraintIconsForcedOn: deps.step2.constraintIconsForcedOn,
    leftTools: deps.leftTools,
    bottomTabs: deps.bottomTabs,
    showSketchDimensions: deps.showSketchDimensions,
    sizeScale: deps.sizeScale,
    snapStrengthPx: deps.snapStrengthPx,
    onChangeSizeScale: deps.onChangeSizeScale,
    onChangeSnapStrengthPx: deps.onChangeSnapStrengthPx,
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
    onOpenCanvasField: (key: string) => {
      if (ui.popupCollapsed) {
        ui.setPopupCollapsed(false);
      }
      ui.pad.openField(key);
    },
    onSelectIdle: deps.onSelectIdle,
    onSelectModeSketch: deps.onSelectModeSketch,
    onSelectModePart: deps.onSelectModePart,
    onSelectBottomTab: deps.onSelectBottomTab,
    onToggleOutliner: () => undefined,
  };
}
