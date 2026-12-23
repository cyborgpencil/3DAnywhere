import type { ReactNode } from 'react';
import type { CameraState, ModeId, ProjectDocument } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import { type LeftRailPartAction } from '@3da/ui';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';
import { withCamScreenProps, type CamSession } from '../cam/useCamSession';
import { withDrawModeScreenProps } from '../draw/withDrawModeScreenProps';
import { withMaterialsScreenProps, type MaterialsSession } from '../materials/useMaterialsSession';
import type { MotionModeSession } from '../motion/useMotionModeSession';
import { withMotionModeScreenProps } from '../motion/withMotionModeScreenProps';
import { withMeasureModeScreenProps } from '../measure/withMeasureModeScreenProps';
import { withElectronicsModeScreenProps } from '../electronics/withElectronicsModeScreenProps';
import { withRenderModeScreenProps } from '../renderMode/withRenderModeScreenProps';
import type { RenderModeSession } from '../renderMode/useRenderModeSession';
import type { MeasureModeSession } from '../measure/useMeasureModeSession';
import type { ElectronicsModeSession } from '../electronics/useElectronicsModeSession';
import { withScanModeScreenProps, type ScanModeSession } from '../scanMode/useScanModeSession';
import { withSvgModeScreenProps, type SvgModeSession } from '../svgMode/useSvgModeSession';
import { ModelSelectChrome, ModelSelectionBar } from '../model/ModelChrome';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { SelectOtherWiring } from '../selectOther/useSelectOther';
import type { MeshToolId } from './meshModeFeature';
import type { MeshModeSession } from './useMeshModeSession';

const MESH_TOOL_LABELS: Readonly<Record<MeshToolId, string>> = {
  add: 'Add',
  extrude: 'Extrude',
  subdivide: 'Subdivide',
  merge: 'Merge',
  delete: 'Delete',
  boolean: 'Boolean',
  relief: '3D Relief',
};

export type MeshScreenDeps = {
  readonly modelUi: ModelWorkspace;
  readonly selectOther: SelectOtherWiring;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly displayUnit: ProjectDocument['units']['displayUnit'];
  readonly displayPrecision: number;
};

type MeshAdaptableScreen = {
  readonly uiMode: unknown;
  readonly contextName?: string | undefined;
  readonly meshActions?: readonly LeftRailPartAction[] | undefined;
  readonly activeToolLabel?: string | null | undefined;
  readonly toolPanelOpen?: boolean | undefined;
  readonly selectToolKind?: React.ComponentProps<typeof ModelSelectChrome>['selectToolKind'];
  readonly selectModifierOp?: React.ComponentProps<typeof ModelSelectChrome>['selectModifierOp'];
  readonly paintRadiusPx?: number | undefined;
  readonly openMenu?: string | undefined;
  readonly viewChrome: ReactNode;
  readonly canvasInteractionLayer?: ReactNode;
};

export function resolveControllerChromeMode<M extends ModeId>(
  baseMode: M,
  modes: {
    readonly cam: CamSession;
    readonly scanMode: ScanModeSession;
    readonly meshMode: MeshModeSession;
    readonly solids: readonly WorldSolidMesh[];
  },
): {
  readonly uiMode: M | 'cam' | 'scan' | 'mesh';
  readonly solidsOverride: readonly WorldSolidMesh[] | undefined;
} {
  const uiMode: M | 'cam' | 'scan' | 'mesh' = modes.cam.active
    ? 'cam'
    : modes.scanMode.active
      ? 'scan'
      : modes.meshMode.active
        ? 'mesh'
        : baseMode;
  return {
    uiMode,
    solidsOverride: modes.meshMode.active ? modes.meshMode.viewportSolids(modes.solids) : undefined,
  };
}

function buildMeshInteractionLayer(
  screenProps: MeshAdaptableScreen,
  meshMode: MeshModeSession,
  deps: MeshScreenDeps,
): ReactNode {
  const { modelUi, selectOther } = deps;
  const meshOnlySolids = modelUi.solids.filter((item: WorldSolidMesh) =>
    item.handleId.startsWith('mesh:'),
  );
  return (
    <ModelSelectChrome
      selectEnabled
      suppressed={screenProps.openMenu === 'canvas-context'}
      selectToolKind={screenProps.selectToolKind}
      selectModifierOp={screenProps.selectModifierOp}
      paintRadiusPx={screenProps.paintRadiusPx}
      isTouch={selectOther.isTouch}
      touchTolerancePx={44}
      multi={modelUi.multi}
      camera={deps.camera}
      viewport={deps.viewport}
      solids={meshOnlySolids}
      baseMeshes={[]}
      filters={modelUi.filters}
      displayUnit={deps.displayUnit}
      displayPrecision={deps.displayPrecision}
      onHoverHit={(hit) => {
        modelUi.setHoveredSolids(hit ? [hit] : []);
      }}
      onSelectHits={meshMode.onSelectHits}
    />
  );
}

/** Adapts screen props when Mesh Mode (`Alt+3`) is active. */
export function withMeshModeScreenProps<T extends MeshAdaptableScreen>(
  screenProps: T,
  meshMode: MeshModeSession,
  deps: MeshScreenDeps,
): T {
  if (!meshMode.active) return screenProps;
  const { modelUi } = deps;
  return {
    ...screenProps,
    uiMode: 'mesh',
    contextName: meshMode.activeBody?.name ?? 'Mesh 1',
    meshActions: meshMode.railActions,
    activeToolLabel:
      (meshMode.activeTool ? MESH_TOOL_LABELS[meshMode.activeTool] : null) ??
      screenProps.activeToolLabel,
    toolPanelOpen: Boolean(screenProps.toolPanelOpen) || meshMode.activeTool !== null,
    canvasInteractionLayer: buildMeshInteractionLayer(screenProps, meshMode, deps),
    viewChrome: (
      <>
        {screenProps.viewChrome}
        <ModelSelectionBar
          visible
          mode={modelUi.selectMode}
          xray={modelUi.xray}
          xrayAuto={modelUi.editingXray}
          multi={modelUi.multi}
          onMode={meshMode.onSelectModeConvert}
          onToggleXray={modelUi.onToggleXray}
          onToggleMulti={modelUi.onToggleMulti}
        />
        <PanelErrorBoundary
          boundaryId="mesh-workspace"
          panelLabel="Mesh workspace"
          placement="workspace"
          modeLabel="mesh"
          onResetPanel={() => {
            resetRegisteredMode('mesh');
          }}
        >
          {meshMode.renderChrome()}
        </PanelErrorBoundary>
      </>
    ),
  };
}

/** Resolves mode-specific rail chrome inputs without bloating the main controller hook. */
export function buildControllerRailChromeInputs(deps: {
  readonly uiMode: 'sketch' | 'part';
  readonly cam: CamSession;
  readonly scanMode: ScanModeSession;
  readonly meshMode: MeshModeSession;
  readonly motionMode: MotionModeSession;
  readonly renderMode: RenderModeSession;
  readonly electronicsMode?: ElectronicsModeSession | undefined;
  readonly solids: readonly WorldSolidMesh[];
}) {
  const chromeMode = resolveControllerChromeMode(deps.uiMode, deps);
  const renderOverlay = deps.renderMode.active
    ? deps.renderMode.showCarvedStock && deps.cam.carvedStockVisual
      ? {
          stock: deps.cam.carvedStockVisual.stock,
          segments: [],
          heightfield: deps.cam.carvedStockVisual,
          cleanStockView: true,
        }
      : null
    : deps.cam.overlay;
  return {
    uiMode: deps.renderMode.active ? ('render' as const) : chromeMode.uiMode,
    solidsOverride: chromeMode.solidsOverride,
    toolPreviewOverride: deps.meshMode.toolPreview ?? undefined,
    camOverlay: renderOverlay,
    pcb3dOverlay: deps.electronicsMode?.pcb3dOverlay ?? null,
    renderLook: deps.renderMode.active ? deps.renderMode.renderLook : null,
    scanClouds: deps.scanMode.worldClouds,
    motionDisplay: deps.motionMode.motionDisplay,
  };
}

/** Applies active mode wrappers (CAM, Materials, SVG, Scan, Motion, Measure, Render, Mesh) to controller screen props. */
export function applyControllerModeOverlays<
  T extends Parameters<typeof withCamScreenProps>[0] &
    Parameters<typeof withMaterialsScreenProps>[0] &
    Parameters<typeof withSvgModeScreenProps>[0] &
    Parameters<typeof withDrawModeScreenProps>[0] &
    Parameters<typeof withScanModeScreenProps>[0] &
    Parameters<typeof withMotionModeScreenProps>[0] &
    Parameters<typeof withMeasureModeScreenProps>[0] &
    Parameters<typeof withElectronicsModeScreenProps>[0] &
    Parameters<typeof withRenderModeScreenProps>[0] &
    MeshAdaptableScreen,
>(
  baseScreen: T,
  modes: {
    readonly cam: CamSession;
    readonly materials: MaterialsSession;
    readonly svgMode: SvgModeSession;
    readonly scanMode: ScanModeSession;
    readonly motionMode: MotionModeSession;
    readonly measureMode: MeasureModeSession;
    readonly electronicsMode?: ElectronicsModeSession | undefined;
    readonly renderMode: RenderModeSession;
    readonly meshMode: MeshModeSession;
  },
  meshDeps: MeshScreenDeps,
): T {
  return withMeshModeScreenProps(
    withRenderModeScreenProps(
      modes.electronicsMode
        ? withElectronicsModeScreenProps(
            withMeasureModeScreenProps(
              withMotionModeScreenProps(
                withScanModeScreenProps(
                  withDrawModeScreenProps(
                    withSvgModeScreenProps(
                      withMaterialsScreenProps(
                        withCamScreenProps(baseScreen, modes.cam),
                        modes.materials,
                      ),
                      modes.svgMode,
                    ),
                    modes.svgMode,
                  ),
                  modes.scanMode,
                ),
                modes.motionMode,
              ),
              modes.measureMode,
            ),
            modes.electronicsMode,
          )
        : withMeasureModeScreenProps(
            withMotionModeScreenProps(
              withScanModeScreenProps(
                withDrawModeScreenProps(
                  withSvgModeScreenProps(
                    withMaterialsScreenProps(
                      withCamScreenProps(baseScreen, modes.cam),
                      modes.materials,
                    ),
                    modes.svgMode,
                  ),
                  modes.svgMode,
                ),
                modes.scanMode,
              ),
              modes.motionMode,
            ),
            modes.measureMode,
          ),
      modes.renderMode,
    ),
    modes.meshMode,
    meshDeps,
  );
}
