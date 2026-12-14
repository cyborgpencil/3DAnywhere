import type { CameraState, DisplayUnit, NodeId } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type {
  ExtrudeSelectionFilterKind,
  ModelSelectMode,
  SelectModifierOp,
  SelectToolKind,
  SelectionFilterState,
} from '@3da/ui';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import type { BooleanSession } from '../boolean/useBooleanSession';
import { handleExtrudeBodyFilterPick } from './extrudeSelectionHelpers';
import { BODY_ONLY_FILTERS, EDGE_ONLY_FILTERS, FACE_ONLY_FILTERS } from './modelPartActions';
import type { GhostPickBinding } from './ghostPick';
import { pickAlignElementAt, pickMeasureElementAt } from './pickFaceAdapter';
import { clearUniversalSnap, probeUniversalSnap } from '../snap/universalSnapHelper';
import type { WorldViewModule } from '../world/worldViewLoader';

export type SelectLayerOptions = {
  readonly allowBodyDoubleClick?: boolean | undefined;
  readonly onEditFeature?: ((featureId: NodeId) => void) | undefined;
  /** Hides selection hover and picks while the canvas context menu is open. */
  readonly suppressed?: boolean | undefined;
  readonly selectToolKind?: SelectToolKind | undefined;
  readonly selectModifierOp?: SelectModifierOp | undefined;
  readonly paintRadiusPx?: number | undefined;
  /** Ghost sketch picking and the hover label (Part mode). */
  readonly pick?: GhostPickBinding | undefined;
  /** True while the last input came from a finger (touch hover). */
  readonly isTouch?: (() => boolean) | undefined;
  readonly touchTolerancePx?: number | undefined;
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
  /** Active Split Face / Body pick mode while the Split panel is open. */
  readonly splitPick?:
    | {
        readonly mode: 'face' | 'body';
        readonly onPickHit: (hit: ModelSelectionRef | null) => void;
      }
    | undefined;
  /** Active Linear / Feature pattern direction or face-axis pick mode while PatternPanel is open. */
  readonly edgePick?:
    | {
        readonly onPickHit: (hit: ModelSelectionRef | null) => void;
        readonly allowFace?: boolean | undefined;
      }
    | undefined;
  /** Long-press hold on Part canvas in click-select mode (opens context menu). */
  readonly onLongPress?:
    ((point: { readonly x: number; readonly y: number }, coarse: boolean) => void) | undefined;
  /** Active 3D base plane quad / solid face pick mode while New sketch panel is open. */
  readonly newSketchPick?:
    | {
        readonly onHover: (point: { readonly x: number; readonly y: number }) => void;
        readonly onTap: (point: { readonly x: number; readonly y: number }) => boolean;
      }
    | undefined;
};

function sameSolidRef(a: ModelSelectionRef, b: ModelSelectionRef): boolean {
  return (
    a.kind === b.kind &&
    a.handleId === b.handleId &&
    a.sketchId === b.sketchId &&
    a.faceId === b.faceId &&
    a.edgeId === b.edgeId &&
    a.vertexId === b.vertexId
  );
}

/**
 * Replace, add or toggle `hits` in the selection. A click with Shift (or Multi on touch) adds an
 * element, or removes it when it is already selected; Ctrl / Cmd+click always toggles. A box
 * with Shift only ever adds, so boxing over a selected body never drops it.
 */
export function applySolidHits(
  current: readonly ModelSelectionRef[],
  hits: readonly ModelSelectionRef[],
  mode: ModelSelectMode,
  fromBox = false,
): ModelSelectionRef[] {
  if (mode === 'replace') return [...hits];
  if (hits.length === 0) return [...current];
  const next = [...current];
  for (const hit of hits) {
    const index = next.findIndex((item) => sameSolidRef(item, hit));
    if (mode === 'subtract') {
      if (index >= 0) next.splice(index, 1);
      continue;
    }
    if (index < 0) next.push(hit);
    else if (mode === 'toggle' || !fromBox) next.splice(index, 1);
  }
  return next;
}

export function selectLayerFilters(
  pickingForBoolean: boolean,
  splitPick: SelectLayerOptions['splitPick'],
  edgePick: SelectLayerOptions['edgePick'],
  extrudeFilter: ExtrudeSelectionFilterKind | undefined,
  defaultFilters: SelectionFilterState,
): SelectionFilterState {
  if (splitPick) return splitPick.mode === 'face' ? FACE_ONLY_FILTERS : BODY_ONLY_FILTERS;
  if (edgePick)
    return edgePick.allowFace ? { ...EDGE_ONLY_FILTERS, face: true } : EDGE_ONLY_FILTERS;
  if (extrudeFilter === 'bodies') return BODY_ONLY_FILTERS;
  if (extrudeFilter === 'faces') return FACE_ONLY_FILTERS;
  return pickingForBoolean ? BODY_ONLY_FILTERS : defaultFilters;
}

export function dispatchSelectLayerHits(args: {
  readonly draft: ExtrudeDraft | null;
  readonly updateDraft: (patch: Partial<ExtrudeDraft>) => void;
  readonly booleanSession: BooleanSession;
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly options: SelectLayerOptions | undefined;
  readonly pickSolids: readonly WorldSolidMesh[];
  readonly hits: readonly ModelSelectionRef[];
  readonly mode: ModelSelectMode;
  readonly fromBox?: boolean | undefined;
  readonly onViewportClear?: (() => void) | undefined;
}): void {
  const {
    draft,
    updateDraft,
    booleanSession,
    setSelectedSolids,
    options,
    pickSolids,
    hits,
    mode,
    fromBox,
    onViewportClear,
  } = args;
  if (options?.splitPick) {
    options.splitPick.onPickHit(hits[0] ?? null);
    return;
  }
  if (options?.edgePick) {
    options.edgePick.onPickHit(hits[0] ?? null);
    return;
  }
  if (booleanSession.open) {
    const hit = hits[0];
    const solid = hit ? pickSolids.find((item) => item.handleId === hit.handleId) : undefined;
    if (solid?.featureId) booleanSession.pickBody(solid.featureId);
    return;
  }
  if (draft !== null && handleExtrudeBodyFilterPick({ draft, pickSolids, hits, updateDraft })) {
    setSelectedSolids((current) => applySolidHits(current, hits, 'toggle', fromBox));
    return;
  }
  if (hits.length === 0 && mode === 'replace') {
    onViewportClear?.();
  }
  setSelectedSolids((current) => applySolidHits(current, hits, mode, fromBox));
}

export type AlignMeasureChromePickProps = {
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly filters: SelectionFilterState;
  readonly isTouch?: (() => boolean) | undefined;
  readonly touchTolerancePx?: number | undefined;
  readonly pick?: GhostPickBinding | undefined;
  readonly onHoverHit?: ((hit: ModelSelectionRef | null) => void) | undefined;
  readonly snapEnabled?: boolean | undefined;
  readonly displayUnit?: DisplayUnit | undefined;
  readonly displayPrecision?: number | undefined;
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
};

/** Probes the Universal Reference Autosnap engine on Part canvas hover. */
export function probePartHoverSnap(
  mod: WorldViewModule,
  props: AlignMeasureChromePickProps,
  point: { readonly x: number; readonly y: number },
  forceEnabled = false,
) {
  return probeUniversalSnap({
    worldView: mod,
    camera: props.camera,
    viewport: props.viewport,
    pointerPx: point,
    solids: props.solids,
    enabled: forceEnabled || props.snapEnabled !== false,
    coarse: props.isTouch?.(),
    displayUnit: props.displayUnit,
    precision: props.displayPrecision,
  });
}

/** Handles hover pointer inside the Move gizmo overlay cleanly with universal snap support. */
export function handleMoveGizmoHover(
  move: {
    readonly activeHandle: unknown;
    readonly pickOriginActive?: boolean | undefined;
    readonly onHoverPointer: (pt: { readonly x: number; readonly y: number }) => void;
  },
  getWorldView: () => WorldViewModule | null,
  props: AlignMeasureChromePickProps,
  point: { readonly x: number; readonly y: number },
): void {
  move.onHoverPointer(point);
  const mod = getWorldView();
  if (mod && (move.pickOriginActive || !move.activeHandle)) {
    probePartHoverSnap(mod, props, point, Boolean(move.pickOriginActive));
  } else {
    clearUniversalSnap();
  }
}

/** Resolves a custom Transform origin pick when Pick Origin is active, otherwise passes through body tap pick. */
export function handleMoveGizmoOriginTap(
  move: {
    readonly pickOriginActive?: boolean | undefined;
    readonly pivotMm?:
      { readonly x: number; readonly y: number; readonly z: number } | null | undefined;
    readonly setCustomOrigin: (
      pointMm: { readonly x: number; readonly y: number; readonly z: number },
      label: string,
    ) => void;
  },
  getWorldView: () => WorldViewModule | null,
  props: AlignMeasureChromePickProps,
  point: { readonly x: number; readonly y: number },
): boolean {
  if (!move.pickOriginActive) return false;
  const mod = getWorldView();
  if (!mod) return true;
  const match = probePartHoverSnap(mod, props, point, true);
  if (match) {
    move.setCustomOrigin(match.target.worldMm, match.target.label);
    clearUniversalSnap();
    return true;
  }
  const picked = mod.pickTransformOriginPoint({
    pointerPx: point,
    camera: props.camera,
    viewport: props.viewport,
    solids: props.solids,
    xray: props.filters.xray,
    coarse: props.isTouch?.(),
    fallbackPlaneZMm: move.pivotMm?.z ?? 0,
  });
  if (picked) {
    move.setCustomOrigin(picked.pointMm, picked.label);
  }
  clearUniversalSnap();
  return true;
}

export function buildSelectLayerEvents(args: {
  readonly draft: ExtrudeDraft | null;
  readonly updateDraft: (patch: Partial<ExtrudeDraft>) => void;
  readonly booleanSession: BooleanSession;
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly setHoveredSolids: (next: ModelSelectionRef[]) => void;
  readonly onViewportClear?: (() => void) | undefined;
  readonly options?: SelectLayerOptions | undefined;
  readonly pickSolids: readonly WorldSolidMesh[];
  readonly onDoubleClickBody?: ((featureId: NodeId) => void) | undefined;
}) {
  return {
    onHoverHit: (hit: ModelSelectionRef | null) => {
      args.setHoveredSolids(hit ? [hit] : []);
    },
    onSelectHits: (
      hits: readonly ModelSelectionRef[],
      mode: ModelSelectMode,
      fromBox?: boolean,
    ) => {
      dispatchSelectLayerHits({
        draft: args.draft,
        updateDraft: args.updateDraft,
        booleanSession: args.booleanSession,
        setSelectedSolids: args.setSelectedSolids,
        options: args.options,
        pickSolids: args.pickSolids,
        hits,
        mode,
        fromBox,
        onViewportClear: args.onViewportClear,
      });
    },
    onDoubleClickBody: args.onDoubleClickBody,
  };
}

export { clearUniversalSnap };

/** Handles Measure/Align hover hit-testing cleanly before default selection resolution. */
export function handleAlignOrMeasureHover(
  mod: WorldViewModule,
  props: AlignMeasureChromePickProps,
  point: { readonly x: number; readonly y: number },
): boolean {
  const clearHover = () => {
    props.onHoverHit?.(null);
    props.pick?.store.setHoverSketch(null);
    props.pick?.store.setChip(null);
  };
  if (props.measureActive) {
    props.onMeasureHover?.(
      pickMeasureElementAt(mod, {
        camera: props.camera,
        viewport: props.viewport,
        point,
        solids: props.solids,
        xray: props.filters.xray,
      }),
      point,
    );
    clearHover();
    return true;
  }
  if (props.alignActive) {
    props.onAlignHover?.(
      pickAlignElementAt(mod, {
        camera: props.camera,
        viewport: props.viewport,
        point,
        solids: props.solids,
        xray: props.filters.xray,
        tolerancePx: props.isTouch?.() ? props.touchTolerancePx : undefined,
      }),
      point,
    );
    clearHover();
    return true;
  }
  clearUniversalSnap();
  return false;
}

/** Handles Measure/Align tap hit-testing cleanly before default selection resolution. */
export function handleAlignOrMeasureTap(
  mod: WorldViewModule,
  props: AlignMeasureChromePickProps,
  point: { readonly x: number; readonly y: number },
  mode: ModelSelectMode,
): boolean {
  if (props.measureActive && props.onMeasurePick) {
    props.onMeasurePick(
      pickMeasureElementAt(mod, {
        camera: props.camera,
        viewport: props.viewport,
        point,
        solids: props.solids,
        xray: props.filters.xray,
      }),
      point,
      mode,
    );
    return true;
  }
  if (props.alignActive && props.onAlignPick) {
    props.onAlignPick(
      pickAlignElementAt(mod, {
        camera: props.camera,
        viewport: props.viewport,
        point,
        solids: props.solids,
        xray: props.filters.xray,
        tolerancePx: props.isTouch?.() ? props.touchTolerancePx : undefined,
      }),
      point,
    );
    return true;
  }
  return false;
}
