import { type NodeId, type Tool } from '@3da/core';
import type { CamSession } from './cam/useCamSession';
import type { useCamAndMaterialsController } from './cam/useCamAndMaterialsController';
import type { useDeviceUiSettings } from './deviceUiSettings';
import type { MaterialsSession } from './materials/useMaterialsSession';
import type { MeshModeSession } from './meshMode/useMeshModeSession';
import type { MotionModeSession } from './motion/useMotionModeSession';
import type { MeasureModeSession } from './measure/useMeasureModeSession';
import type { ElectronicsModeSession } from './electronics/useElectronicsModeSession';
import type { RenderModeSession } from './renderMode/useRenderModeSession';
import type { AppRuntime } from './runtime';
import type { ScanModeSession } from './scanMode/useScanModeSession';
import type { SelectOtherWiring } from './selectOther/useSelectOther';
import { buildSketchLayersProps } from './sketch/useSketchLayers';
import type { Sketch3DSession } from './sketch3d/useSketch3DSession';
import type { useSendSketchSession } from './sendSketch/useSendSketchSession';
import {
  buildBottomTabItems,
  type useRuntimeSubscriptions,
  type useToastNotifier,
} from './sketchControllerHelpers';
import {
  desktopAssembleFields,
  deviceUiFields,
  type useRailChromeFor,
  type useViewportModelFor,
  visibleToolLabelFor,
} from './sketchControllerWiring';
import { assembleSketchScreenProps } from './sketchScreenAssembler';
import type { useSketchOnFaceFor } from './sketchSubToolWorkspaces';
import { buildRailToolGroups } from './sketchViewModel';
import type { SolidToolsSession } from './solid-tools/useSolidToolsSession';
import type { SvgModeSession } from './svgMode/useSvgModeSession';
import type { railCallbacksFor } from './align/alignChrome';
import type { useUiOverlayWiring } from './useSketchAppControllerHelpers';

export type BaseScreenPropsDeps<TWs> = {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly toast: ReturnType<typeof useToastNotifier>['toast'];
  readonly showToast: ReturnType<typeof useToastNotifier>['showToast'];
  readonly clearToast: ReturnType<typeof useToastNotifier>['clearToast'];
  readonly activeTool: Tool | null;
  readonly ui: ReturnType<typeof useUiOverlayWiring>;
  readonly ws: TWs;
  readonly deviceUi: ReturnType<typeof useDeviceUiSettings>;
  readonly modeHandlers: ReturnType<typeof useCamAndMaterialsController>['modeHandlers'];
  readonly sketchOnFace: ReturnType<typeof useSketchOnFaceFor>;
  readonly deleteSelectedFeatureRef?: { current: () => boolean } | undefined;
  readonly editFeatureRef?: { current: (featureId: NodeId) => void } | undefined;
  readonly selectOther: SelectOtherWiring;
  readonly cam: CamSession;
  readonly materials: MaterialsSession;
  readonly meshMode: MeshModeSession;
  readonly svgMode: SvgModeSession;
  readonly scanMode: ScanModeSession;
  readonly motionMode: MotionModeSession;
  readonly measureMode: MeasureModeSession;
  readonly electronicsMode: ElectronicsModeSession;
  readonly renderMode: RenderModeSession;
  readonly sketch3d: Sketch3DSession;
  readonly sendSketch: ReturnType<typeof useSendSketchSession>;
};

/** Assembles base SketchScreen props for the root app controller. */
export function assembleBaseScreenForController<
  TWs extends {
    readonly step2: Parameters<typeof assembleSketchScreenProps>[0]['step2'];
    readonly modelUi: Parameters<typeof desktopAssembleFields>[0];
    readonly outliner: { readonly selectedSketchId: string | null };
    readonly uiMode: 'sketch' | 'part';
    readonly numericFieldKeys: readonly string[];
    readonly solidTools: SolidToolsSession;
  },
>(
  deps: BaseScreenPropsDeps<TWs>,
  vm: ReturnType<typeof useViewportModelFor>,
  railCallbacks: ReturnType<typeof railCallbacksFor>,
  measuredChrome: ReturnType<typeof useRailChromeFor>,
) {
  const { runtime, rt, activeTool, ui, ws } = deps;
  const { step2, modelUi, outliner, uiMode } = ws;
  return assembleSketchScreenProps({
    runtime,
    rt,
    toast: deps.toast,
    clearToast: deps.clearToast,
    outlinerSelectedSketchId: outliner.selectedSketchId,
    activeTool,
    numericFieldKeys: ws.numericFieldKeys,
    step2,
    ui,
    vm,
    visibleToolLabel: visibleToolLabelFor(activeTool, rt),
    leftTools: buildRailToolGroups(runtime.registry.list(), rt.toolSnapshot.activeToolId),
    railCallbacks,
    chrome: measuredChrome,
    uiMode,
    bottomTabs: buildBottomTabItems(rt.doc, uiMode),
    showSketchDimensions: step2.showSketchDimensions,
    ...deviceUiFields(deps.deviceUi),
    ...deps.modeHandlers,
    ...desktopAssembleFields(modelUi, deps.showToast),
    sketchOnFaceContext: deps.sketchOnFace.contextMenuOption,
    onStartChangePlane: deps.sketchOnFace.onStartChangePlane,
    sketchPlaneMenu: deps.sketchOnFace.sketchPlaneMenu,
    sendSketchOpen: deps.sendSketch.open,
    onOpenSendSketch: deps.sendSketch.openSendSketch,
    selectOtherContext: deps.selectOther.contextOption,
    sketchLayers: buildSketchLayersProps(runtime, rt),
  });
}
