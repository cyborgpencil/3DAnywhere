import { type CameraState, type DisplayUnit, type Feature, type NodeId } from '@3da/core';
import type { FeatureRebuildReport } from '@3da/kernel';
import { hoverChipFor, resolveTopmost, type GhostPickBinding } from './ghostPick';
import { sketchSelectionRef } from './partSketchInput';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type {
  ModelSelectMode,
  SelectModifierOp,
  SelectToolKind,
  SelectionBarMode,
  SelectionFilterState,
} from '@3da/ui';
import { buildModelRegionPickHandlers } from './modelRegionHandlers';
import type { ReactElement } from 'react';
export { HolePanelChrome } from '../hole/HolePanelChrome';
export { FilletPanelChrome } from '../fillet/FilletPanelChrome';
export { ModelWorkspaceChrome, type ModelWorkspaceChromeProps } from './ModelWorkspaceChrome';
export { MovePanelChrome } from './movePanelChrome';
import { LazyHoleCanvasOverlay } from '../hole/LazyHolePanel';
import type { HoleSession } from '../hole/useHoleSession';
import { BridgeCanvasOverlay } from '../bridge/BridgeCanvasOverlay';
import type { BridgeSession } from '../bridge/useBridgeSession';
import { RevolveCanvasOverlay } from '../revolve/RevolveCanvasOverlay';
import type { RevolveDraft } from '../../../features/revolve/src/index';
import { FilletCanvasOverlay } from '../fillet/FilletCanvasOverlay';
import type { FilletDraft } from '../../../features/fillet/src/types';
import { LazyModelSelectLayer, LazyMoveGizmoOverlay, LazySelectionBar } from '../panels/LazyPanels';
import type { MoveGizmoSession } from './useMoveGizmoSession';
import { ExtrudeHandleChrome, type ExtrudeHandleBinding } from './ExtrudeHandleChrome';
import {
  hoverExtrudePick,
  tapExtrudePick,
  type ExtrudeRegionPickBinding,
} from './extrudeRegionPick';
import { ExtrudeRegionsOverlay } from './ExtrudeRegionsOverlay';
import type { SelectLayerOptions } from './modelSelectLayerHelpers';
import { BODY_ONLY_FILTERS } from './modelPartActions';
import { pickFilletEdgeAt, type EdgePickResult } from './pickEdgeAdapter';
import {
  clearUniversalSnap,
  handleAlignOrMeasureHover,
  handleAlignOrMeasureTap,
  handleMoveGizmoHover,
  handleMoveGizmoOriginTap,
  probePartHoverSnap,
} from './modelSelectLayerHelpers';
import { pickBodyFeatureIdAt, pickSolidElementAt } from './pickFaceAdapter';
import type { BodyMeshView } from './rebuildController';
import { getLoadedWorldView, loadWorldView, type WorldViewModule } from '../world/worldViewLoader';

/** Part-mode selection bar (Body / Vertex / Edge / Face, X-ray), shown when selecting. */
export function ModelSelectionBar(props: {
  readonly visible: boolean;
  readonly mode: SelectionBarMode;
  readonly xray: boolean;
  readonly xrayAuto?: boolean | undefined;
  readonly multi: boolean;
  readonly onMode: (mode: SelectionBarMode) => void;
  readonly onToggleXray: () => void;
  readonly onToggleMulti: () => void;
}): ReactElement | null {
  if (!props.visible) {
    return null;
  }
  return (
    <LazySelectionBar
      mode={props.mode}
      xray={props.xray}
      xrayAuto={props.xrayAuto}
      onMode={props.onMode}
      onToggleXray={props.onToggleXray}
      multi={props.multi}
      onToggleMulti={props.onToggleMulti}
    />
  );
}

export type { GhostPickBinding } from './ghostPick';

type ModelSelectChromeProps = {
  readonly pick?: GhostPickBinding | undefined;
  /** True while the last input came from a finger (touch hover under a held finger). */
  readonly isTouch?: (() => boolean) | undefined;
  readonly touchTolerancePx?: number | undefined;
  readonly selectEnabled: boolean;
  readonly suppressed?: boolean | undefined;
  readonly selectToolKind?: SelectToolKind | undefined;
  readonly selectModifierOp?: SelectModifierOp | undefined;
  readonly paintRadiusPx?: number | undefined;
  readonly multi: boolean;
  readonly camera: CameraState;
  readonly getCamera?: (() => CameraState) | undefined;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly baseMeshes: readonly BodyMeshView[];
  readonly features?: readonly Feature[] | undefined;
  readonly featureReports?: readonly FeatureRebuildReport[] | undefined;
  readonly filters: SelectionFilterState;
  readonly displayUnit?: DisplayUnit | undefined;
  readonly displayPrecision?: number | undefined;
  readonly onSelectHits: (
    hits: readonly ModelSelectionRef[],
    mode: ModelSelectMode,
    fromBox?: boolean,
  ) => void;
  readonly onDoubleClickBody?: ((featureId: NodeId) => void) | undefined;
  readonly onHoverHit?: ((hit: ModelSelectionRef | null) => void) | undefined;
  readonly moveGizmo?: MoveGizmoSession | undefined;
  /** Extrude depth handle while the Extrude panel is open (frames `design/panel-behaviour/`). */
  readonly extrudeHandle?: ExtrudeHandleBinding | null | undefined;
  readonly extrudeRegionPick?: ExtrudeRegionPickBinding | null | undefined;
  readonly hole?: HoleSession | undefined;
  readonly bridge?: BridgeSession | undefined;
  readonly filletActive?: boolean | undefined;
  /** Fillet / Chamfer draft for the canvas bands and size label (frame `solid-07`). */
  readonly filletDraft?: FilletDraft | null | undefined;
  readonly revolveDraft?: RevolveDraft | null | undefined;
  readonly onFilletHoverEdge?: ((result: EdgePickResult | null) => void) | undefined;
  readonly onFilletPickEdge?:
    ((result: EdgePickResult | null, mode: ModelSelectMode) => void) | undefined;
  readonly snapEnabled?: boolean | undefined;
  readonly measureActive?: boolean | undefined;
  readonly onMeasureHover?:
    | ((hit: ModelSelectionRef | null, point?: { readonly x: number; readonly y: number }) => void)
    | undefined;
  readonly onMeasurePick?:
    | ((
        hit: ModelSelectionRef | null,
        point: { readonly x: number; readonly y: number },
        mode?: ModelSelectMode,
      ) => void)
    | undefined;
  readonly alignActive?: boolean | undefined;
  readonly onAlignHover?:
    | ((hit: ModelSelectionRef | null, point?: { readonly x: number; readonly y: number }) => void)
    | undefined;
  readonly onAlignPick?:
    | ((hit: ModelSelectionRef | null, point?: { readonly x: number; readonly y: number }) => void)
    | undefined;
  readonly onLongPress?:
    ((point: { readonly x: number; readonly y: number }, coarse: boolean) => void) | undefined;
  readonly newSketchPick?: SelectLayerOptions['newSketchPick'];
};

function liveCameraProps(props: ModelSelectChromeProps): ModelSelectChromeProps {
  if (!props.getCamera) return props;
  const camera = props.getCamera();
  return camera === props.camera ? props : { ...props, camera };
}

function pickFilletWithMod(
  mod: WorldViewModule,
  props: ModelSelectChromeProps,
  point: { readonly x: number; readonly y: number },
): EdgePickResult | null {
  const baseSolids: WorldSolidMesh[] = props.baseMeshes.map((m) => ({
    handleId: m.handleId,
    featureId: m.featureId,
    mesh: m.mesh,
  }));
  return pickFilletEdgeAt(mod, {
    camera: props.getCamera?.() ?? props.camera,
    viewport: props.viewport,
    point,
    solids: baseSolids,
    meshes: props.baseMeshes,
  });
}

function edgeResultToRef(result: EdgePickResult | null): ModelSelectionRef | null {
  if (!result) return null;
  return { kind: 'edge', handleId: result.handleId, edgeId: result.edgeId };
}

function pickAt(
  mod: WorldViewModule,
  props: ModelSelectChromeProps,
  point: { readonly x: number; readonly y: number },
): ModelSelectionRef | null {
  return pickSolidElementAt(mod, {
    camera: props.getCamera?.() ?? props.camera,
    viewport: props.viewport,
    point,
    solids: props.solids,
    filters: props.filters,
    tolerancePx: props.isTouch?.() ? props.touchTolerancePx : undefined,
  });
}

function resolvePick(
  mod: WorldViewModule,
  props: ModelSelectChromeProps,
  point: { readonly x: number; readonly y: number },
) {
  return resolveTopmost(mod, props, point, pickAt(mod, props, point), props.pick);
}

function handleHoverPick(
  props: ModelSelectChromeProps,
  point: { readonly x: number; readonly y: number },
  source: 'pointer' | 'touch' = 'pointer',
): void {
  if (props.newSketchPick) {
    clearUniversalSnap();
    props.newSketchPick.onHover(point);
    return;
  }
  if (hoverExtrudePick(props, point)) {
    clearUniversalSnap();
    props.onHoverHit?.(null);
    return;
  }
  const mod = getLoadedWorldView();
  if (!mod) {
    void loadWorldView().catch(() => undefined);
    return;
  }
  if (props.filletActive) {
    clearUniversalSnap();
    const result = pickFilletWithMod(mod, props, point);
    props.onFilletHoverEdge?.(result);
    props.onHoverHit?.(edgeResultToRef(result));
    return;
  }
  const liveProps = liveCameraProps(props);
  if (handleAlignOrMeasureHover(mod, liveProps, point)) return;
  probePartHoverSnap(mod, liveProps, point);
  const resolved = resolvePick(mod, liveProps, point);
  props.onHoverHit?.(resolved.solid);
  const pick = props.pick;
  if (pick) {
    pick.store.setHoverSketch(resolved.ghostSketchId);
    pick.store.setChip(hoverChipFor(pick, props.solids, resolved, point, source));
  }
}

function handleTapPick(
  props: ModelSelectChromeProps,
  point: { readonly x: number; readonly y: number },
  mode: ModelSelectMode,
): void {
  if (props.newSketchPick && props.newSketchPick.onTap(point)) return;
  if (tapExtrudePick(props, point)) return;
  const apply = (mod: WorldViewModule): void => {
    const liveProps = liveCameraProps(props);
    if (props.filletActive && props.onFilletPickEdge) {
      props.onFilletPickEdge(pickFilletWithMod(mod, liveProps, point), mode);
      return;
    }
    if (handleAlignOrMeasureTap(mod, liveProps, point, mode)) return;
    const resolved = resolvePick(mod, liveProps, point);
    const pick = props.pick;
    if (pick && resolved.ghostSketchId !== null) {
      pick.store.pickSketch(resolved.ghostSketchId, mode);
      props.onSelectHits([sketchSelectionRef(resolved.ghostSketchId)], mode);
      return;
    }
    if (pick && mode === 'replace') pick.store.clearPicked();
    props.onSelectHits(resolved.solid === null ? [] : [resolved.solid], mode);
  };
  const mod = getLoadedWorldView();
  if (mod) {
    apply(mod);
  } else {
    void loadWorldView().then(apply, () => undefined);
  }
}

function handleDoubleClickPick(
  props: ModelSelectChromeProps,
  point: { readonly x: number; readonly y: number },
): void {
  const onDoubleClickBody = props.onDoubleClickBody;
  if (!onDoubleClickBody || props.filletActive) return;
  const apply = (mod: WorldViewModule): void => {
    const featureId = pickBodyFeatureIdAt(mod, {
      camera: props.getCamera?.() ?? props.camera,
      viewport: props.viewport,
      point,
      solids: props.solids,
      features: props.features,
      featureReports: props.featureReports,
    });
    if (featureId !== null) {
      onDoubleClickBody(featureId);
    }
  };
  const mod = getLoadedWorldView();
  if (mod) {
    apply(mod);
  } else {
    void loadWorldView().then(apply, () => undefined);
  }
}

function filletOverlayFor(props: ModelSelectChromeProps): ReactElement | null {
  if (!props.filletActive || !props.filletDraft) return null;
  return (
    <FilletCanvasOverlay
      draft={props.filletDraft}
      meshes={props.baseMeshes}
      camera={props.camera}
      viewport={props.viewport}
      displayUnit={props.displayUnit ?? 'mm'}
      displayPrecision={props.displayPrecision ?? 0.01}
    />
  );
}

function revolveOverlayFor(props: ModelSelectChromeProps): ReactElement | null {
  if (!props.revolveDraft) return null;
  return (
    <RevolveCanvasOverlay
      draft={props.revolveDraft}
      meshes={props.baseMeshes}
      camera={props.camera}
      viewport={props.viewport}
    />
  );
}

function handleChromeFor(props: ModelSelectChromeProps): ReactElement {
  return (
    <>
      {revolveOverlayFor(props)}
      {props.extrudeRegionPick ? (
        <ExtrudeRegionsOverlay
          binding={props.extrudeRegionPick}
          camera={props.camera}
          viewport={props.viewport}
        />
      ) : null}
      {props.extrudeHandle ? (
        <ExtrudeHandleChrome
          binding={props.extrudeHandle}
          camera={props.camera}
          viewport={props.viewport}
        />
      ) : null}
    </>
  );
}

function renderMoveGizmoOverlay(
  move: MoveGizmoSession,
  props: ModelSelectChromeProps,
): ReactElement {
  return (
    <LazyMoveGizmoOverlay
      active
      mode={move.mode}
      hoveredHandle={move.hoveredHandle}
      activeHandle={move.activeHandle}
      customOrigin={move.isCustomOrigin}
      pickOriginActive={move.pickOriginActive}
      pivotMm={move.pivotMm}
      labels={move.labels}
      readout={move.readout}
      anchors={move.anchors}
      deltaMm={move.deltaMm}
      rotationDeg={move.rotationDeg}
      scale={move.scale}
      viewport={props.viewport}
      imperativeSync={move.imperativeSync}
      onHoverPointer={(point) => {
        handleMoveGizmoHover(move, getLoadedWorldView, liveCameraProps(props), point);
      }}
      onHoverEnd={() => {
        move.onHoverEnd();
        clearUniversalSnap();
      }}
      onDragStart={move.onDragStart}
      onDragMove={move.onDragMove}
      onDragEnd={move.onDragEnd}
      onRightClickCancel={move.onRightClickCancel}
      onCanvasTap={(point, tapMode) => {
        const liveProps = liveCameraProps(props);
        if (handleMoveGizmoOriginTap(move, getLoadedWorldView, liveProps, point)) return;
        handleTapPick({ ...liveProps, filters: BODY_ONLY_FILTERS }, point, tapMode);
      }}
    />
  );
}

function renderInteractiveSelectSurface(
  props: ModelSelectChromeProps,
  handle: ReactElement,
): ReactElement {
  const regionHandlers = buildModelRegionPickHandlers({
    camera: props.camera,
    getCamera: props.getCamera,
    viewport: props.viewport,
    solids: props.solids,
    filters: props.filters,
    filletActive: props.filletActive,
    measureActive: props.measureActive,
    extrudeRegionActive: props.extrudeRegionPick?.active,
    onSelectHits: props.onSelectHits,
  });
  return (
    <>
      <LazyModelSelectLayer
        enabled={
          props.selectEnabled || Boolean(props.measureActive) || Boolean(props.newSketchPick)
        }
        suppressed={props.suppressed}
        selectToolKind={props.selectToolKind}
        selectModifierOp={props.selectModifierOp}
        paintRadiusPx={props.paintRadiusPx}
        multi={props.multi}
        onHover={(point, source) => {
          handleHoverPick(props, point, source);
        }}
        isTouch={props.isTouch}
        onHoverEnd={() => {
          clearUniversalSnap();
          props.extrudeRegionPick?.onHoverRegion(null);
          props.onMeasureHover?.(null);
          props.onHoverHit?.(null);
          props.pick?.store.setHoverSketch(null);
          props.pick?.store.setChip(null);
        }}
        onTap={(point, mode) => {
          handleTapPick(props, point, mode);
        }}
        onBox={regionHandlers.onBox}
        onCircle={regionHandlers.onCircle}
        onLasso={regionHandlers.onLasso}
        onPaintStroke={regionHandlers.onPaintStroke}
        onDoubleClick={
          props.onDoubleClickBody
            ? (point) => {
                handleDoubleClickPick(props, point);
              }
            : undefined
        }
        onLongPress={
          !props.filletActive &&
          !props.measureActive &&
          !props.alignActive &&
          !props.newSketchPick &&
          !props.extrudeRegionPick?.active
            ? props.onLongPress
            : undefined
        }
      />
      {filletOverlayFor(props)}
      {handle}
    </>
  );
}

export function ModelSelectChrome(props: ModelSelectChromeProps): ReactElement | null {
  const move = props.moveGizmo;
  if (move?.open && !move.noSelection && move.pivotMm !== null) {
    return renderMoveGizmoOverlay(move, props);
  }
  const handle = handleChromeFor(props);
  const hole = props.hole;
  if (hole?.open && hole.draft) {
    return (
      <>
        <LazyHoleCanvasOverlay
          draft={hole.draft}
          hover={hole.hoverState}
          camera={props.camera}
          viewport={props.viewport}
          displayUnit={props.displayUnit ?? 'mm'}
          displayPrecision={props.displayPrecision ?? 0.01}
          ghostCount={hole.meshes?.length}
          onDragPoint={hole.onDragPoint}
        />
        <LazyModelSelectLayer
          enabled
          multi={false}
          isTouch={props.isTouch}
          onHover={hole.onCanvasHover}
          onHoverEnd={hole.onCanvasHoverEnd}
          onTap={(point) => {
            hole.onCanvasClick(point);
          }}
          onBox={() => undefined}
        />
      </>
    );
  }
  const bridge = props.bridge;
  if (bridge?.open && bridge.draft) {
    return (
      <>
        <BridgeCanvasOverlay
          bridge={bridge}
          camera={props.camera}
          viewport={props.viewport}
          displayUnit={props.displayUnit ?? 'mm'}
          displayPrecision={props.displayPrecision ?? 0.01}
        />
        <LazyModelSelectLayer
          enabled
          multi={false}
          isTouch={props.isTouch}
          onHover={bridge.onCanvasHover}
          onHoverEnd={bridge.onCanvasHoverEnd}
          onTap={bridge.onCanvasClick}
          onBox={() => undefined}
        />
      </>
    );
  }
  if (!props.selectEnabled && !props.measureActive && !props.newSketchPick) {
    return handle;
  }
  return renderInteractiveSelectSurface(props, handle);
}
