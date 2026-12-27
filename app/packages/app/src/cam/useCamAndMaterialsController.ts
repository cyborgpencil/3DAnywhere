import { useMemo, useRef } from 'react';
import { isFeatureEnabled, type CameraState, type ModeId, type ProjectDocument } from '@3da/core';
import type { BodyMeshView } from '../model/rebuildController';
import { useCamSession } from './useCamSession';
import { useElectronicsModeSession } from '../electronics/useElectronicsModeSession';
import { useMaterialsSession } from '../materials/useMaterialsSession';
import { formatWoodMaterialLabel } from '../meshMode/meshReliefHandlers';
import { meshHandleId } from '../meshMode/meshHandleIds';
import { useMeshModeSession } from '../meshMode/useMeshModeSession';
import { useMeasureModeSession } from '../measure/useMeasureModeSession';
import { useMotionModeSession } from '../motion/useMotionModeSession';
import { useRenderModeSession } from '../renderMode/useRenderModeSession';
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
  readonly electronicsMode: ReturnType<typeof useElectronicsModeSession>;
  readonly renderMode: ReturnType<typeof useRenderModeSession>;
  readonly getLastNonRenderMode: () => ModeId;
  readonly recordNonRenderMode: (mode: ModeId) => void;
}) {
  return (id: ModeId) => {
    if (id === 'render') {
      const fromMode = deps.getLastNonRenderMode();
      activatePartMode(deps.runtime);
      deps.modelUi.setAppMode('model');
      void deps.renderMode.enter(fromMode, Boolean(deps.cam.carvedStockVisual));
      return;
    }
    deps.recordNonRenderMode(id);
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
    else if (id === 'electronics') void deps.electronicsMode.enter();
  };
}

function computeMeshBoundsMm(pos: Float32Array) {
  if (pos.length < 3) {
    return { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } };
  }
  let minX = pos[0] ?? 0;
  let minY = pos[1] ?? 0;
  let minZ = pos[2] ?? 0;
  let maxX = minX;
  let maxY = minY;
  let maxZ = minZ;
  for (let i = 3; i + 2 < pos.length; i += 3) {
    const x = pos[i] ?? 0;
    const y = pos[i + 1] ?? 0;
    const z = pos[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } };
}

function useCamBodyMeshes(
  built: readonly BodyMeshView[] | undefined,
  solids: ReturnType<
    typeof useWithSolidTools<ReturnType<typeof useControllerWorkspaces>>
  >['modelUi']['solids'],
): readonly BodyMeshView[] {
  return useMemo(() => {
    const base = built ?? [];
    const seen = new Set(base.map((m) => m.handleId));
    const extras: BodyMeshView[] = [];
    for (const solid of solids) {
      if (solid.preview || seen.has(solid.handleId)) continue;
      seen.add(solid.handleId);
      extras.push({
        handleId: solid.handleId,
        featureId: solid.featureId ?? solid.bodyId ?? null,
        mesh: {
          ...solid.mesh,
          handleId: solid.handleId,
          boundingBoxMm: computeMeshBoundsMm(solid.mesh.positionsMm),
        },
      });
    }
    return extras.length > 0 ? [...base, ...extras] : base;
  }, [built, solids]);
}

function createReliefCamSendHandler(
  runtime: AppRuntime,
  ws: ReturnType<typeof useWithSolidTools<ReturnType<typeof useControllerWorkspaces>>>,
  cam: ReturnType<typeof useCamSession>,
) {
  return (
    payload: Parameters<typeof ws.modelUi.setSelectedSolids>[0] extends never
      ? never
      : {
          readonly bodyId: Parameters<typeof meshHandleId>[0];
          readonly setup: Parameters<typeof cam.enterWithSetup>[0];
          readonly woodMaterial: Parameters<typeof formatWoodMaterialLabel>[0];
          readonly reliefDepthMm: number;
        },
  ) => {
    activatePartMode(runtime);
    ws.modelUi.setAppMode('model');
    ws.modelUi.setSelectedSolids(() => [{ kind: 'body', handleId: meshHandleId(payload.bodyId) }]);
    void cam.enterWithSetup(payload.setup, {
      materialLabel: formatWoodMaterialLabel(payload.woodMaterial),
      reliefDepthMm: payload.reliefDepthMm,
    });
  };
}

function resolveActiveNonRenderMode(args: {
  readonly cam: ReturnType<typeof useCamSession>;
  readonly materials: ReturnType<typeof useMaterialsSession>;
  readonly meshMode: ReturnType<typeof useMeshModeSession>;
  readonly svgMode: ReturnType<typeof useSvgModeSession>;
  readonly scanMode: ReturnType<typeof useScanModeSession>;
  readonly motionMode: ReturnType<typeof useMotionModeSession>;
  readonly measureMode: ReturnType<typeof useMeasureModeSession>;
  readonly electronicsMode: ReturnType<typeof useElectronicsModeSession>;
  readonly uiMode: string;
}): ModeId {
  if (args.cam.active) return 'cam';
  if (args.materials.active) return 'materials';
  if (args.meshMode.active) return 'mesh';
  if (args.svgMode.active) return 'svg';
  if (args.scanMode.active) return 'scan';
  if (args.motionMode.active) return 'motion';
  if (args.measureMode.active) return 'measure';
  if (args.electronicsMode.active) return 'electronics';
  return args.uiMode === 'sketch' ? (isFeatureEnabled('drawMode') ? 'draw' : 'sketch') : 'part';
}

function createReturnToModeHandler(deps: {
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
  readonly electronicsMode: ReturnType<typeof useElectronicsModeSession>;
}) {
  return (targetMode: ModeId) => {
    deps.runtime.modeHost.cancelActive(targetMode);
    if (targetMode === 'sketch' || targetMode === 'draw') {
      deps.modelUi.setAppMode('sketch');
      return;
    }
    activatePartMode(deps.runtime);
    deps.modelUi.setAppMode('model');
    if (targetMode === 'cam') void deps.cam.enter();
    else if (targetMode === 'materials') void deps.materials.enter();
    else if (targetMode === 'mesh') void deps.meshMode.enter();
    else if (targetMode === 'svg') void deps.svgMode.enter();
    else if (targetMode === 'scan') void deps.scanMode.enter();
    else if (targetMode === 'motion') void deps.motionMode.enter();
    else if (targetMode === 'measure') void deps.measureMode.enter();
    else if (targetMode === 'electronics') void deps.electronicsMode.enter();
  };
}

function createPcbCamSendHandler(
  runtime: AppRuntime,
  ws: ReturnType<typeof useWithSolidTools<ReturnType<typeof useControllerWorkspaces>>>,
  cam: ReturnType<typeof useCamSession>,
) {
  return (
    spec: Parameters<
      NonNullable<Parameters<typeof useElectronicsModeSession>[0]['onSendPcbToCam']>
    >[0],
  ) => {
    runtime.modeHost.cancelActive('cam');
    activatePartMode(runtime);
    ws.modelUi.setAppMode('model');
    void cam.enterWithPcbIsolation({
      setup: spec.setup,
      stock: spec.stock,
      isolationTool: spec.isolationTool,
      cutDepthMm: spec.cutDepthMm,
      isolationPasses: spec.isolationPasses,
      traceWidthMm: spec.traceWidthMm,
      isolationLoops: spec.isolationLoops,
      profileLabel: spec.profile.label,
      drillCount: spec.summary.drillCount,
      dowelCount: spec.summary.dowelCount,
    });
  };
}

function useOtherModeSessions(
  runtime: AppRuntime,
  doc: ProjectDocument,
  ws: ReturnType<typeof useWithSolidTools<ReturnType<typeof useControllerWorkspaces>>>,
  cam: ReturnType<typeof useCamSession>,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  onEnterDraw: () => void,
) {
  const measureMode = useMeasureModeSession({
    runtime,
    doc,
    showToast,
    onEnterDrawMode: onEnterDraw,
  });
  const electronicsMode = useElectronicsModeSession({
    runtime,
    doc,
    showToast,
    onSendPcbToCam: createPcbCamSendHandler(runtime, ws, cam),
  });
  return { measureMode, electronicsMode };
}

function createOpenPartsToolHandler(
  ws: ReturnType<typeof useWithSolidTools<ReturnType<typeof useControllerWorkspaces>>>,
) {
  return (tool: string) => {
    ws.modelUi.setAppMode('model');
    if (tool === 'extrude') ws.modelUi.onExtrudeTap();
    else if (tool === 'revolve') ws.modelUi.onRevolveTap();
    else if (tool === 'hole') ws.modelUi.onHoleTap();
    else if (tool === 'bridge') ws.modelUi.onBridgeTap();
    else if (tool === 'fillet') ws.modelUi.onFilletTap();
    else if (tool === 'loft') ws.solidTools.openTool('loft');
    else if (tool === 'sweep') ws.solidTools.openTool('sweep');
    else if (tool === 'shell') ws.solidTools.openTool('shell');
    else if (tool === 'mirror-body') ws.solidTools.openTool('mirror-body');
    else if (tool === 'circular-pattern') ws.solidTools.openTool('circular-pattern');
    else if (tool === 'split') ws.split.openSplit();
    else if (tool === 'pattern') ws.pattern.openPattern();
    else ws.modelUi.booleanSession.openBoolean();
  };
}

function useCoreModeSessions(deps: {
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
    meshes: useCamBodyMeshes(ws.modelUi.builtMeshes, ws.modelUi.solids),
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
    onOpenPartsTool: createOpenPartsToolHandler(ws),
  });
  const motionMode = useMotionModeSession({ runtime, doc, solids: ws.modelUi.solids, showToast });
  const meshMode = useMeshModeSession({
    runtime,
    doc,
    camera,
    viewport,
    modelUi: ws.modelUi,
    showToast,
    onSendReliefToCam: createReliefCamSendHandler(runtime, ws, cam),
  });
  const { measureMode, electronicsMode } = useOtherModeSessions(
    runtime,
    doc,
    ws,
    cam,
    showToast,
    () => {
      if (isFeatureEnabled('drawMode')) ws.modelUi.setAppMode('sketch');
      else void svgMode.enter();
    },
  );
  return {
    runtime,
    modelUi: ws.modelUi,
    cam,
    materials,
    meshMode,
    svgMode,
    scanMode,
    motionMode,
    measureMode,
    electronicsMode,
  };
}

/** Hosts lazy CAM, Materials, Mesh, SVG, Scan, Motion, Measure, and Render mode sessions. */
export function useCamAndMaterialsController(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly ws: ReturnType<typeof useWithSolidTools<ReturnType<typeof useControllerWorkspaces>>>;
  readonly ui: Parameters<typeof useControllerModeHandlers>[0]['ui'];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const shared = useCoreModeSessions(deps);
  const lastNonRenderModeRef = useRef<ModeId>('part');
  const renderMode = useRenderModeSession({
    runtime: deps.runtime,
    showToast: deps.showToast,
    onReturnToMode: createReturnToModeHandler(shared),
  });
  const modeHandlers = useControllerModeHandlers({
    runtime: deps.runtime,
    ...deps.ws,
    ui: deps.ui,
    onEnterMode: createModeEnterHandler({
      ...shared,
      renderMode,
      getLastNonRenderMode: () => {
        const cur = resolveActiveNonRenderMode({ ...shared, uiMode: deps.ws.uiMode });
        lastNonRenderModeRef.current = cur;
        return cur;
      },
      recordNonRenderMode: (mode) => {
        if (mode !== 'render') lastNonRenderModeRef.current = mode;
      },
    }),
  });
  return {
    cam: shared.cam,
    materials: shared.materials,
    meshMode: shared.meshMode,
    svgMode: shared.svgMode,
    scanMode: shared.scanMode,
    motionMode: shared.motionMode,
    measureMode: shared.measureMode,
    electronicsMode: shared.electronicsMode,
    renderMode,
    modeHandlers,
  };
}
