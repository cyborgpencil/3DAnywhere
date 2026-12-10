import type { ProjectDocument } from '@3da/core';
import { useCamSession } from './useCamSession';
import { useMaterialsSession } from '../materials/useMaterialsSession';
import { useMotionModeSession } from '../motion/useMotionModeSession';
import { useScanModeSession } from '../scanMode/useScanModeSession';
import { useSvgModeSession } from '../svgMode/useSvgModeSession';
import type { AppRuntime } from '../runtime';
import { activatePartMode } from '../sketchControllerHelpers';
import { useControllerModeHandlers } from '../sketchSubToolWorkspaces';
import type { useControllerWorkspaces } from '../useSketchAppController';
import type { useWithSolidTools } from '../solid-tools/useSolidToolsSession';

/** Hosts lazy CAM, Materials, and SVG mode sessions and connects Mode dropdown transitions. */
export function useCamAndMaterialsController(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly ws: ReturnType<typeof useWithSolidTools<ReturnType<typeof useControllerWorkspaces>>>;
  readonly ui: Parameters<typeof useControllerModeHandlers>[0]['ui'];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { runtime, doc, ws, ui, showToast } = deps;
  const cam = useCamSession({
    runtime,
    doc,
    meshes: ws.modelUi.builtMeshes ?? [],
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
  const motionMode = useMotionModeSession({
    runtime,
    doc,
    solids: ws.modelUi.solids,
    showToast,
  });
  const modeHandlers = useControllerModeHandlers({
    runtime,
    ...ws,
    ui,
    onEnterMode: (id) => {
      if (id === 'cam') {
        activatePartMode(runtime);
        ws.modelUi.setAppMode('model');
        void cam.enter();
      } else if (id === 'materials') {
        activatePartMode(runtime);
        ws.modelUi.setAppMode('model');
        void materials.enter();
      } else if (id === 'svg') {
        void svgMode.enter();
      } else if (id === 'scan') {
        activatePartMode(runtime);
        ws.modelUi.setAppMode('model');
        void scanMode.enter();
      } else if (id === 'motion') {
        activatePartMode(runtime);
        ws.modelUi.setAppMode('model');
        void motionMode.enter();
      }
    },
  });
  return { cam, materials, svgMode, scanMode, motionMode, modeHandlers };
}
