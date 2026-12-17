import { isFeatureEnabled, type CameraState, type ModeId, type ProjectDocument } from '@3da/core';
import { useCamSession } from './useCamSession';
import { useMaterialsSession } from '../materials/useMaterialsSession';
import { useMeshModeSession } from '../meshMode/useMeshModeSession';
import { useMeasureModeSession } from '../measure/useMeasureModeSession';
import { useMotionModeSession } from '../motion/useMotionModeSession';
import { useScanModeSession } from '../scanMode/useScanModeSession';
import { useSvgModeSession } from '../svgMode/useSvgModeSession';
import type { AppRuntime } from '../runtime';
import { activatePartMode } from '../sketchControllerHelpers';
import { useControllerModeHandlers } from '../sketchSubToolWorkspaces';
import type { useControllerWorkspaces } from '../useSketchAppController';
import type { useWithSolidTools } from '../solid-tools/useSolidToolsSession';

function createModeEnterHandler(deps: {
  readonly runtime: AppRuntime;
  readonly modelUi: ReturnType<
    typeof useWithSolidTools<ReturnType<typeof useControllerWorkspaces>>
  >['modelUi'];
  readonly cam: ReturnType<typeof useCamSession>;
  readonly materials: ReturnType<typeof useMaterialsSession>;
  readonly meshMode: ReturnType<typeof useMeshModeSession>;
  readonly svgMode: ReturnType<typeof useSvgModeSession>;
  readonly scanMode: ReturnType<typeof useScanModeSession>;
  readonly motionMode: ReturnType<typeof useMotionModeSession>;
  readonly measureMode: ReturnType<typeof useMeasureModeSession>;
}) {
  return (id: ModeId) => {
    if (id === 'svg') {
      void deps.svgMode.enter();
      return;
    }
    activatePartMode(deps.runtime);
    deps.modelUi.setAppMode('model');
    if (id === 'cam') void deps.cam.enter();
    else if (id === 'materials') void deps.materials.enter();
    else if (id === 'mesh') void deps.meshMode.enter();
    else if (id === 'scan') void deps.scanMode.enter();
    else if (id === 'motion') void deps.motionMode.enter();
    else if (id === 'measure') void deps.measureMode.enter();
  };
}

/** Hosts lazy CAM, Materials, Mesh, SVG, Scan, and Motion mode sessions and connects Mode dropdown transitions. */
export function useCamAndMaterialsController(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly ws: ReturnType<typeof useWithSolidTools<ReturnType<typeof useControllerWorkspaces>>>;
  readonly ui: Parameters<typeof useControllerModeHandlers>[0]['ui'];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { runtime, doc, camera, viewport, ws, ui, showToast } = deps;
  const cam = useCamSession({
    runtime,
    doc,
    meshes: ws.modelUi.builtMeshes ?? [],
    selectedSolids: ws.modelUi.selectedSolids,
    showToast,
  });
  const materials = useMaterialsSession({
    runtime,
    doc,
    solids: ws.modelUi.solids,
    selectedSolids: ws.modelUi.selectedSolids,
    showToast,
  });
  const svgMode = useSvgModeSession({
    runtime,
    doc,
    modelUi: ws.modelUi,
    artwork: ws.artwork,
    machineExport: ws.machineExport,
    trace: ws.trace,
    openMenu: ui.openMenu,
    setOpenMenu: ui.setOpenMenu,
    showToast,
  });
  const scanMode = useScanModeSession({
    runtime,
    doc,
    showToast,
    onExitToSketch: () => {
      ws.modelUi.setAppMode('sketch');
    },
  });
  const motionMode = useMotionModeSession({ runtime, doc, solids: ws.modelUi.solids, showToast });
  const meshMode = useMeshModeSession({
    runtime,
    doc,
    camera,
    viewport,
    modelUi: ws.modelUi,
    showToast,
  });
  const measureMode = useMeasureModeSession({
    runtime,
    doc,
    showToast,
    onEnterDrawMode: () => {
      if (isFeatureEnabled('drawMode')) ws.modelUi.setAppMode('sketch');
      else void svgMode.enter();
    },
  });
  const modeHandlers = useControllerModeHandlers({
    runtime,
    ...ws,
    ui,
    onEnterMode: createModeEnterHandler({
      runtime,
      modelUi: ws.modelUi,
      cam,
      materials,
      meshMode,
      svgMode,
      scanMode,
      motionMode,
      measureMode,
    }),
  });
  return { cam, materials, meshMode, svgMode, scanMode, motionMode, measureMode, modeHandlers };
}
