import type { ReactNode } from 'react';
import type { RailFlyoutItem, TimelineStripProps } from '@3da/ui';
import { isFeatureEnabled, type Tool, type ToolEvent } from '@3da/core';
import type { AppRuntime } from './runtime';
import type { useStep2Controller } from './useStep2Controller';
import type { ModelWorkspace } from './model/useModelWorkspace';
import type { OutlinerWorkspace } from './outliner/useOutliner';
import type { MoveSession } from './move/useMoveSession';
import type { SplitSession } from './split/useSplitSession';
import type { PatternSession } from './pattern/usePatternSession';
import type { ArtworkSessions } from './machine/artworkSessions';
import type { ProjectImageSessions } from './images/useProjectImageSessions';
import type { useConstructSession } from './construct/useConstructSession';
import type { ParamAddonSession } from './paramAddon/useParamAddonSession';
import type { ProjectFilesWorkspace } from './files/useProjectFiles';
import type { MachineExportSession } from './machine/useMachineExport';
import { overlayActionArgs } from './overlayActionArgs';
import { usePartAlignForController } from './align/alignChrome';
import { useSketchAlignSession } from './align/useSketchAlignSession';
import { usePartMeasureForController } from './measure/measureChrome';
import { useSketchAuxTools } from './sketchAux';
import type { SelectOtherWiring } from './selectOther/useSelectOther';
import type { useDeviceUiSettings } from './deviceUiSettings';
import type { useCamAndMaterialsController } from './cam/useCamAndMaterialsController';
import type { useSketchOnFaceFor } from './sketchSubToolWorkspaces';
import type { SolidToolsSession } from './solid-tools/useSolidToolsSession';
import type { useFeaturePopupAndDelete } from './model/useFeaturePopupAndDelete';
import { buildControllerBottomTimeline } from './bottomTimelineWiring';
import { resolveRightSliderForController } from './rightSliderMapping';
import { applyControllerModeOverlays } from './meshMode/meshScreenAdapter';
import type { useRuntimeSubscriptions } from './sketchControllerHelpers';
import { useUiBridgesAndBackNav } from './sketchControllerWiring';
import {
  constructActionCallbacks,
  useCollapseOnIdleTool,
  useSyncSketchSelectOptions,
  useUiOverlayState,
} from './sketchSubToolWorkspaces';
import type { useControllerActionRefs } from './sketchSubToolWorkspaces';
import { useArraySession, withArrayScreenProps } from './array/useArraySession';
import { arrayDepsFor } from './useRailChromeFor';
import { useWithTextEmbossScreenProps } from './textEmboss/useTextEmbossSession';
import type { CustomNumberPadBridge } from './useSketchNumberPad';
import { useRuntimeActionHooks } from './useSketchNumberPad';

export function bindSketchControllerRefs(
  refs: ReturnType<typeof useControllerActionRefs>,
  sketchOnFace: ReturnType<typeof useSketchOnFaceFor>,
  modes: ReturnType<typeof useCamAndMaterialsController>,
  ui: {
    readonly setOpenMenu: (
      menu: Parameters<ReturnType<typeof useUiOverlayState>['setOpenMenu']>[0],
    ) => void;
  },
): void {
  refs.svgEnterWithRef.current = (fn) => {
    if (isFeatureEnabled('drawMode')) {
      modes.modeHandlers.onSelectModeSketch();
      fn();
    } else if (modes.svgMode.active) {
      fn();
    } else {
      void modes.svgMode.enter(fn);
    }
  };
  refs.svgExtrudeRef.current = modes.svgMode.openSvgExtrude;
  refs.editSketchRef.current = modes.modeHandlers.openSketchById;
  refs.startSketchAnywhereToolRef.current = modes.modeHandlers.startSketchAnywhereTool;
  refs.changePlaneOutlinerRef.current = (sketchId) => {
    modes.modeHandlers.openSketchById(sketchId);
    ui.setOpenMenu('change-plane');
  };
  refs.animateBoxRef.current = modes.motionMode.startBoxPreview;
  refs.enterElectronicsRef.current = () => {
    modes.modeHandlers.onSelectMode('electronics');
  };
  refs.sketchOnFaceShortcutRef.current = sketchOnFace.onCreateSketchOnFace;
  refs.ensureDefaultPlaneRef.current = sketchOnFace.ensureDefaultPlaneForTypedApply;
  refs.startChangePlaneRef.current = sketchOnFace.onStartChangePlane;
  refs.changePlaneTapRef.current = sketchOnFace.onTap;
}

export function buildControllerRefCallbacks(refs: ReturnType<typeof useControllerActionRefs>) {
  return {
    onExtrudeShortcut: () => {
      refs.extrudeShortcutRef.current();
    },
    onSketchOnFace: (opts?: { readonly silentIfNone?: boolean }) =>
      refs.sketchOnFaceShortcutRef.current(opts),
    onStartSketchAnywhereTool: (toolId: string) => {
      refs.startSketchAnywhereToolRef.current(toolId);
    },
    onCreate3DSketch: () => {
      refs.start3DSketchRef.current();
    },
    onSendSketch: () => {
      refs.sendSketchRef.current();
    },
    onEnterElectronicsMode: () => {
      refs.enterElectronicsRef.current();
    },
    onStartChangePlane: () => {
      refs.startChangePlaneRef.current();
    },
    ensureDefaultPlaneForTypedApply: () => {
      refs.ensureDefaultPlaneRef.current();
    },
    onChangePlaneTap: (e: Parameters<typeof refs.changePlaneTapRef.current>[0]) =>
      refs.changePlaneTapRef.current(e),
    onEnterSvgModeWith: (fn: () => void) => {
      refs.svgEnterWithRef.current(fn);
    },
    onOpenSvgExtrude: () => {
      refs.svgExtrudeRef.current();
    },
    onDeleteSelectedFeature: () => refs.deleteSelectedFeatureRef.current(),
    onUndoOverride: () => {
      refs.globalUndoRef.current();
    },
    onRedoOverride: () => {
      refs.globalRedoRef.current();
    },
    sketch3dPadBridge: {
      isActive: () => Boolean(refs.sketch3dPadBridgeRef.current?.isActive()),
      getFieldKeys: () => refs.sketch3dPadBridgeRef.current?.getFieldKeys?.() ?? [],
      getSpec: (key: string) => refs.sketch3dPadBridgeRef.current?.getSpec(key) ?? null,
      applyValue: (key: string, value: number) => {
        refs.sketch3dPadBridgeRef.current?.applyValue(key, value);
      },
    },
  };
}

export type UiOverlayWiringDeps = {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly modelUi: ModelWorkspace;
  readonly outliner: OutlinerWorkspace;
  readonly move: MoveSession;
  readonly split: SplitSession;
  readonly pattern: PatternSession;
  readonly artwork: ArtworkSessions;
  readonly projectImages: ProjectImageSessions;
  readonly files: ProjectFilesWorkspace;
  readonly construct: ReturnType<typeof useConstructSession>;
  readonly paramAddon: ParamAddonSession;
  readonly uiMode: 'sketch' | 'part';
  readonly machineExport: MachineExportSession;
  readonly trace: Parameters<typeof overlayActionArgs>[0]['trace'];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly clearToast: () => void;
  readonly onExportProject: (() => void) | undefined;
  readonly onExtrudeShortcut: () => void;
  readonly onSketchOnFace: (opts?: { readonly silentIfNone?: boolean }) => boolean;
  readonly onStartSketchAnywhereTool?: ((toolId: string) => void) | undefined;
  readonly onCreate3DSketch?: (() => void) | undefined;
  readonly onSendSketch?: (() => void) | undefined;
  readonly onEnterElectronicsMode?: (() => void) | undefined;
  readonly sketch3dPadBridge?: CustomNumberPadBridge | undefined;
  readonly onStartChangePlane?: (() => void) | undefined;
  readonly ensureDefaultPlaneForTypedApply?: (() => void) | undefined;
  readonly onChangePlaneTap: (event: ToolEvent) => boolean;
  readonly onOpenSvgExtrude?: (() => void) | undefined;
  readonly onEnterSvgModeWith?: ((fn: () => void) => void) | undefined;
  readonly onDeleteSelectedFeature?: (() => boolean) | undefined;
  readonly onUndoOverride?: (() => void) | undefined;
  readonly onRedoOverride?: (() => void) | undefined;
};

function paramAddonMenuCallbacks(
  uiState: ReturnType<typeof useUiOverlayState>,
  paramAddon: UiOverlayWiringDeps['paramAddon'],
) {
  return {
    onParamAddonTap: () => {
      uiState.setOpenMenu('none');
      paramAddon.openPanel();
    },
    onBoltTap: () => {
      uiState.setOpenMenu('none');
      paramAddon.openBolt();
    },
    onNutTap: () => {
      uiState.setOpenMenu('none');
      paramAddon.openNut();
    },
    onBoltToolTap: () => {
      uiState.setOpenMenu('none');
      paramAddon.openBolt();
    },
  };
}

export function useUiOverlayWiring(deps: UiOverlayWiringDeps) {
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
    sketch3dPadBridge: deps.sketch3dPadBridge,
    showToast: deps.showToast,
    clearToast: deps.clearToast,
    uiState,
    ensureDefaultPlaneForTypedApply: deps.ensureDefaultPlaneForTypedApply,
    onUndoOverride: deps.onUndoOverride,
    onRedoOverride: deps.onRedoOverride,
  });
  const aux = useSketchAuxTools(deps.runtime, deps.onSendSketch, deps.onEnterElectronicsMode);
  const partMeasure = usePartMeasureForController({
    runtime: deps.runtime,
    modelUi: deps.modelUi,
    uiMode: deps.uiMode,
    splitOpen: deps.split.open,
    patternOpen: deps.pattern.open,
    onClearPointMeasure: aux.cancel,
  });
  const partAlign = usePartAlignForController({
    runtime: deps.runtime,
    modelUi: deps.modelUi,
    uiMode: deps.uiMode,
    splitOpen: deps.split.open,
    patternOpen: deps.pattern.open,
    onBeforeOpen: () => {
      aux.cancel();
      partMeasure.cancel();
    },
    showToast: deps.showToast,
  });
  const sketchAlign = useSketchAlignSession({
    runtime: deps.runtime,
    uiMode: deps.uiMode,
    camera: deps.rt.camera,
    viewport: deps.rt.viewport,
    activeToolId: deps.rt.toolSnapshot.activeToolId,
    showToast: deps.showToast,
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
      partAlign,
      sketchAlign,
      machineExportOpen: deps.machineExport.open,
      onOpenMachineExport: deps.machineExport.openExportMachine,
      onCloseMachineExport: deps.machineExport.closeExportMachine,
      trace: deps.trace,
      onOpenSvgExtrude: deps.onOpenSvgExtrude,
      onEnterSvgModeWith: deps.onEnterSvgModeWith,
      ...constructActionCallbacks(uiState, deps.construct),
      paramAddonOpen: deps.paramAddon.open,
      cancelParamAddon: deps.paramAddon.cancel,
      ...paramAddonMenuCallbacks(uiState, deps.paramAddon),
      onDeleteSelectedFeature: deps.onDeleteSelectedFeature,
    }),
  );
  return { ...uiState, pad, handlers, backNav, aux, partMeasure, partAlign, sketchAlign };
}

export function finalizeControllerScreen<
  TScreen extends Parameters<typeof applyControllerModeOverlays>[0] &
    Parameters<typeof buildControllerBottomTimeline>[0]['screen'],
>(
  deps: Parameters<typeof applyControllerModeOverlays>[1] & {
    readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
    readonly ui: ReturnType<typeof useUiOverlayWiring>;
    readonly ws: {
      readonly uiMode: Parameters<typeof buildControllerBottomTimeline>[0]['uiMode'];
      readonly modelUi: ModelWorkspace;
      readonly split: SplitSession;
      readonly paramAddon: ParamAddonSession;
      readonly outliner: OutlinerWorkspace;
      readonly solidTools: SolidToolsSession;
    };
    readonly sketchOnFace: ReturnType<typeof useSketchOnFaceFor>;
    readonly deviceUi: ReturnType<typeof useDeviceUiSettings>;
    readonly modeHandlers: ReturnType<typeof useCamAndMaterialsController>['modeHandlers'];
    readonly activeTool: Tool | null;
  },
  screenWithTimelinePopup: TScreen,
  timelineWithPopup: TimelineStripProps,
  featurePopupCtrl: ReturnType<typeof useFeaturePopupAndDelete>,
  selectOther: SelectOtherWiring,
) {
  const { rt, ui, ws, sketchOnFace } = deps;
  const finalScreen = applyControllerModeOverlays(
    {
      ...screenWithTimelinePopup,
      bottomTimeline: buildControllerBottomTimeline({
        doc: rt.doc,
        uiMode: ws.uiMode,
        modelTimeline: timelineWithPopup,
        selectedSolids: ws.modelUi.selectedSolids,
        solids: ws.modelUi.solids,
        canHole: ws.modelUi.canHole,
        canFillet: ws.modelUi.canFillet,
        canSplit: ws.split.canSplit,
        newSketchOpen: ui.openMenu === 'new-sketch',
        outlinerSelectedSketchId: ws.outliner.selectedSketchId,
        onCreateSketchOnFace: sketchOnFace.onCreateSketchOnFace,
        openSketchById: deps.modeHandlers.openSketchById,
        onSelectModePart: deps.modeHandlers.onSelectModePart,
        openParamPanel: ws.paramAddon.openPanel,
        onAnimateInstance: ws.paramAddon.onAnimateInstance,
        onOpenFeatureMenu: featurePopupCtrl.openFeatureMenu,
        onOpenParametricMenu: featurePopupCtrl.openParametricMenu,
        onDeleteFeature: featurePopupCtrl.requestDeleteFeature,
        screen: screenWithTimelinePopup,
      }),
      rightSlider: resolveRightSliderForController({
        displayUnit: rt.doc.units.displayUnit,
        deviceUi: deps.deviceUi,
        ui,
        activeTool: deps.activeTool,
        modelUi: ws.modelUi,
        split: ws.split,
      }),
    },
    deps,
    {
      modelUi: ws.modelUi,
      selectOther,
      camera: rt.camera,
      viewport: rt.viewport,
      displayUnit: rt.doc.units.displayUnit,
      displayPrecision: rt.doc.units.precision,
    },
  );
  return {
    ...finalScreen,
    featurePopup: featurePopupCtrl.featurePopup,
    deleteFeaturePrompt: featurePopupCtrl.deleteFeaturePrompt,
  };
}

/** Attaches Array + lazy 3D Text / Emboss props around the base controller screen. */
export function useWithArrayAndTextEmbossScreen<
  T extends {
    readonly shapesItems?: readonly RailFlyoutItem[] | undefined;
    readonly partMoreItems?: readonly RailFlyoutItem[] | undefined;
    readonly viewChrome: ReactNode;
    readonly canvasUnderlay?: ReactNode | undefined;
  },
>(
  deps: {
    readonly runtime: AppRuntime;
    readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
    readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
    readonly ws: {
      readonly uiMode: string;
      readonly solidTools: SolidToolsSession;
      readonly move: MoveSession;
      readonly split: SplitSession;
      readonly pattern: PatternSession;
      readonly modelUi: ModelWorkspace;
    };
  },
  screen: T,
) {
  const arraySession = useArraySession(arrayDepsFor(deps as Parameters<typeof arrayDepsFor>[0]));
  const withArray = withArrayScreenProps(screen, arraySession, deps.ws.uiMode);
  return useWithTextEmbossScreenProps({
    runtime: deps.runtime,
    doc: deps.rt.doc,
    camera: deps.rt.camera,
    viewport: deps.rt.viewport,
    uiMode: deps.ws.uiMode,
    showToast: deps.showToast,
    modelUi: deps.ws.modelUi,
    cancelOthers: [
      arraySession.cancelArray,
      deps.ws.solidTools.cancel,
      deps.ws.move.cancel,
      deps.ws.split.cancelSplit,
      deps.ws.pattern.cancelPattern,
    ],
    screen: withArray,
  });
}
