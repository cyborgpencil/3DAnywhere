import type { CameraState, DisplayUnit, Feature, NodeId } from '@3da/core';
import type { FeatureRebuildReport } from '@3da/kernel';
import { hoverChipFor, resolveTopmost, type GhostPickBinding } from './ghostPick';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type {
  ModelSelectMode,
  MoveFieldKey,
  NumberPadKey,
  SelectionBarMode,
  SelectionFilterState,
} from '@3da/ui';
import type { ReactElement } from 'react';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import { LazyHoleCanvasOverlay } from '../hole/LazyHolePanel';
import type { HoleSession } from '../hole/useHoleSession';
export { HolePanelChrome } from '../hole/HolePanelChrome';
export { FilletPanelChrome } from '../fillet/FilletPanelChrome';
import { RevolveCanvasOverlay } from '../revolve/RevolveCanvasOverlay';
import type { RevolveDraft } from '../../../features/revolve/src/index';
import { FilletCanvasOverlay } from '../fillet/FilletCanvasOverlay';
import type { FilletDraft } from '../../../features/fillet/src/types';
import {
  LazyExtrudePanel,
  LazyModelSelectLayer,
  LazyMoveGizmoOverlay,
  LazyMovePanel,
  LazySelectionBar,
} from '../panels/LazyPanels';
import type { MoveGizmoSession } from './useMoveGizmoSession';
import { ExtrudeHandleChrome, type ExtrudeHandleBinding } from './ExtrudeHandleChrome';
import { pickExtrudeRegionAt, type ExtrudeRegionPickBinding } from './extrudeRegionPick';
import { ExtrudeRegionsOverlay } from './ExtrudeRegionsOverlay';
import { pickFilletEdgeAt, type EdgePickResult } from './pickEdgeAdapter';
import { pickBodyFeatureIdAt, pickSolidElementAt } from './pickFaceAdapter';
import type { BodyMeshView } from './rebuildController';
import { getLoadedWorldView, loadWorldView, type WorldViewModule } from '../world/worldViewLoader';

/** Part-mode selection bar (Body / Vertex / Edge / Face, X-ray), shown when selecting. */
export function ModelSelectionBar(props: {
  readonly visible: boolean;
  readonly mode: SelectionBarMode;
  readonly xray: boolean;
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
      onMode={props.onMode}
      onToggleXray={props.onToggleXray}
      multi={props.multi}
      onToggleMulti={props.onToggleMulti}
    />
  );
}

export type ModelWorkspaceChromeProps = {
  readonly openSketch?: boolean | undefined;
  readonly hasExistingBody: boolean;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly draft: ExtrudeDraft | null;
  readonly editingName?: string | undefined;
  readonly headerSubtitle?: string | undefined;
  readonly regionMode?: 'all' | 'pick' | undefined;
  readonly onRegionMode?: ((mode: 'all' | 'pick') => void) | undefined;
  readonly canApply: boolean;
  readonly engineStatus?: 'idle' | 'loading' | 'ready' | 'error' | undefined;
  readonly engineError?: string | null | undefined;
  readonly onRetryEngine?: (() => void) | undefined;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: 'extrude-distance' | 'extrude-thickness') => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onDirection: (value: ExtrudeDirection) => void;
  readonly onOperation: (value: 'add' | 'cut' | 'new') => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

export type { GhostPickBinding } from './ghostPick';

type ModelSelectChromeProps = {
  readonly pick?: GhostPickBinding | undefined;
  /** True while the last input came from a finger (touch hover under a held finger). */
  readonly isTouch?: (() => boolean) | undefined;
  readonly selectEnabled: boolean;
  readonly suppressed?: boolean | undefined;
  readonly multi: boolean;
  readonly camera: CameraState;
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
  readonly filletActive?: boolean | undefined;
  /** Fillet / Chamfer draft for the canvas bands and size label (frame `solid-07`). */
  readonly filletDraft?: FilletDraft | null | undefined;
  readonly revolveDraft?: RevolveDraft | null | undefined;
  readonly onFilletHoverEdge?: ((result: EdgePickResult | null) => void) | undefined;
  readonly onFilletPickEdge?:
    ((result: EdgePickResult | null, mode: ModelSelectMode) => void) | undefined;
};

type ExtrudeDirection = ExtrudeDraft['direction'];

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
    camera: props.camera,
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
    camera: props.camera,
    viewport: props.viewport,
    point,
    solids: props.solids,
    filters: props.filters,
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
  if (props.extrudeRegionPick?.active) {
    props.extrudeRegionPick.onHoverRegion(
      pickExtrudeRegionAt(props.extrudeRegionPick, point, props.camera, props.viewport),
    );
    return;
  }
  const mod = getLoadedWorldView();
  if (!mod) {
    void loadWorldView().catch(() => undefined);
    return;
  }
  if (props.filletActive) {
    const result = pickFilletWithMod(mod, props, point);
    props.onFilletHoverEdge?.(result);
    props.onHoverHit?.(edgeResultToRef(result));
    return;
  }
  const resolved = resolvePick(mod, props, point);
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
  if (props.extrudeRegionPick?.active) {
    const hitId = pickExtrudeRegionAt(props.extrudeRegionPick, point, props.camera, props.viewport);
    if (hitId) props.extrudeRegionPick.onToggleRegion(hitId);
    return;
  }
  const apply = (mod: WorldViewModule): void => {
    if (props.filletActive && props.onFilletPickEdge) {
      props.onFilletPickEdge(pickFilletWithMod(mod, props, point), mode);
      return;
    }
    const resolved = resolvePick(mod, props, point);
    const pick = props.pick;
    if (pick && resolved.ghostSketchId !== null) {
      pick.store.pickSketch(resolved.ghostSketchId, mode);
      if (mode === 'replace') props.onSelectHits([], 'replace');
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

function handleBoxPick(
  props: ModelSelectChromeProps,
  box: { readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number },
  mode: ModelSelectMode,
): void {
  if (props.filletActive || props.extrudeRegionPick?.active) return;
  const apply = (mod: WorldViewModule): void => {
    props.onSelectHits(
      mod.boxSelectWorldSolids({
        camera: props.camera,
        viewport: props.viewport,
        box,
        solids: props.solids,
        filters: props.filters,
      }),
      mode,
      true,
    );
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
      camera: props.camera,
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
  viewport: ModelSelectChromeProps['viewport'],
): ReactElement {
  return (
    <LazyMoveGizmoOverlay
      active
      hoveredHandle={move.hoveredHandle}
      activeHandle={move.activeHandle}
      labels={move.labels}
      readout={move.readout}
      anchors={move.anchors}
      deltaMm={move.deltaMm}
      viewport={viewport}
      onHoverPointer={move.onHoverPointer}
      onHoverEnd={move.onHoverEnd}
      onDragStart={move.onDragStart}
      onDragMove={move.onDragMove}
      onDragEnd={move.onDragEnd}
      onRightClickCancel={move.onRightClickCancel}
    />
  );
}

export function ModelSelectChrome(props: ModelSelectChromeProps): ReactElement | null {
  const move = props.moveGizmo;
  if (move?.open) {
    return renderMoveGizmoOverlay(move, props.viewport);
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
        />
        <LazyModelSelectLayer
          enabled
          multi={false}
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
  if (!props.selectEnabled) {
    return handle;
  }
  return (
    <>
      <LazyModelSelectLayer
        enabled={props.selectEnabled}
        suppressed={props.suppressed}
        multi={props.multi}
        onHover={(point, source) => {
          handleHoverPick(props, point, source);
        }}
        isTouch={props.isTouch}
        onHoverEnd={() => {
          props.extrudeRegionPick?.onHoverRegion(null);
          props.onHoverHit?.(null);
          props.pick?.store.setHoverSketch(null);
          props.pick?.store.setChip(null);
        }}
        onTap={(point, mode) => {
          handleTapPick(props, point, mode);
        }}
        onBox={(box, mode) => {
          handleBoxPick(props, box, mode);
        }}
        onDoubleClick={
          props.onDoubleClickBody
            ? (point) => {
                handleDoubleClickPick(props, point);
              }
            : undefined
        }
      />
      {filletOverlayFor(props)}
      {handle}
    </>
  );
}

export function MovePanelChrome(props: {
  readonly move: MoveGizmoSession;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly canApply: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: MoveFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  if (!props.move.open) {
    return <></>;
  }
  return (
    <LazyMovePanel
      deltaMm={props.move.deltaMm}
      snapMode={props.move.snapMode}
      displayUnit={props.displayUnit}
      displayPrecision={props.displayPrecision}
      editingFieldKey={props.editingFieldKey}
      editingBuffer={props.editingBuffer}
      activeAxis={props.move.activeAxis}
      canApply={props.canApply}
      showKeypadButton={props.showKeypadButton}
      padVisible={props.padVisible}
      onTogglePad={props.onTogglePad}
      onOpenField={props.onOpenField}
      onPadKey={props.onPadKey}
      onPadNext={props.onPadNext}
      onPadDone={props.onPadDone}
      onSnapMode={props.move.setSnapMode}
      onApply={props.onApply}
      onCancel={props.onCancel}
    />
  );
}

export function ModelWorkspaceChrome(props: ModelWorkspaceChromeProps): ReactElement {
  if (props.draft === null) {
    return <></>;
  }
  return (
    <LazyExtrudePanel
      distanceMm={props.draft.distanceMm}
      direction={props.draft.direction}
      operation={props.draft.operation}
      hasExistingBody={props.hasExistingBody}
      openSketch={props.openSketch}
      thicknessMm={props.draft.thicknessMm ?? 0}
      displayUnit={props.displayUnit}
      displayPrecision={props.displayPrecision}
      editingFieldKey={props.editingFieldKey}
      editingBuffer={props.editingBuffer}
      canApply={props.canApply}
      engineStatus={props.engineStatus}
      engineError={props.engineError}
      onRetryEngine={props.onRetryEngine}
      editingName={props.editingName}
      headerSubtitle={props.headerSubtitle}
      regionMode={props.regionMode}
      onRegionMode={props.onRegionMode}
      showKeypadButton={props.showKeypadButton}
      padVisible={props.padVisible}
      onTogglePad={props.onTogglePad}
      onOpenField={props.onOpenField}
      onPadKey={props.onPadKey}
      onPadNext={props.onPadNext}
      onPadDone={props.onPadDone}
      onDirection={props.onDirection}
      onOperation={props.onOperation}
      onApply={props.onApply}
      onCancel={props.onCancel}
    />
  );
}
