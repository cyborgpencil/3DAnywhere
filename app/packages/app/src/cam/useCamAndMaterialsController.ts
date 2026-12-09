import type { ProjectDocument } from '@3da/core';
import { useCamSession } from './useCamSession';
import { useMaterialsSession } from '../materials/useMaterialsSession';
import type { AppRuntime } from '../runtime';
import { activatePartMode } from '../sketchControllerHelpers';
import { useControllerModeHandlers } from '../sketchSubToolWorkspaces';
import type { useControllerWorkspaces } from '../useSketchAppController';
import type { useWithSolidTools } from '../solid-tools/useSolidToolsSession';

/** Hosts lazy CAM and Materials mode sessions and connects Mode dropdown transitions. */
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
      }
    },
  });
  return { cam, materials, modeHandlers };
}
