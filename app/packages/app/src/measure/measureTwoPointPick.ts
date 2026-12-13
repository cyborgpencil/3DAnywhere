import type { Point2D } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { UniversalSnapKind } from '../../../features/ref-center-snap/src/types';
import type { AppRuntime } from '../runtime';
import { scheduleRefSnapPreload } from '../snap/refSnapLoader';
import { clearUniversalSnap, probeUniversalSnap } from '../snap/universalSnapHelper';
import { getLoadedWorldView, type WorldViewModule } from '../world/worldViewLoader';
import { resolveTwoPointPickFromSources, snapPickFilters } from './measureTwoPoint';
import type { TwoPointStore } from './measureTwoPointStore';

const ALL_MEASURE_SNAP_KINDS = new Set<UniversalSnapKind>([
  'circle-center',
  'circle-quadrant',
  'rect-midpoint',
  'edge-midpoint',
  'face-center',
  'part-center',
]);

const NO_MIDPOINT_SNAP_KINDS = new Set<UniversalSnapKind>([
  'circle-center',
  'circle-quadrant',
  'face-center',
  'part-center',
]);

function preferFaceFromHit(
  hit: ModelSelectionRef | null,
): { readonly handleId: string; readonly faceId: number } | undefined {
  return hit?.kind === 'face' && hit.faceId !== undefined
    ? { handleId: hit.handleId, faceId: hit.faceId }
    : undefined;
}

function probeMeasureUniversalSnap(
  runtime: AppRuntime,
  solids: readonly WorldSolidMesh[],
  worldView: WorldViewModule,
  pointPx: Point2D,
  preferFace?: { readonly handleId: string; readonly faceId: number },
) {
  const globalSnapEnabled = runtime.snapSettings.getSettings().enabled;
  const twoState = runtime.measureTwoPoint.getState();
  const enabled = globalSnapEnabled && (twoState.mode !== 'two-point' || twoState.snap.enabled);
  if (!enabled) {
    clearUniversalSnap();
    return null;
  }
  const units = runtime.store.getDocument().units;
  return probeUniversalSnap({
    worldView,
    camera: runtime.store.getCamera(),
    viewport: runtime.getCanvasSize(),
    pointerPx: pointPx,
    solids,
    enabled: true,
    coarse: runtime.getLastInputDevice() === 'touch',
    includeKinds:
      twoState.mode === 'two-point' && !twoState.snap.midpoint
        ? NO_MIDPOINT_SNAP_KINDS
        : ALL_MEASURE_SNAP_KINDS,
    preferFace,
    displayUnit: units.displayUnit,
    precision: units.precision,
  });
}

/** Syncs the universal reference autosnap highlight while hovering in Measure mode. */
export function syncMeasureHoverUniversalSnap(
  runtime: AppRuntime,
  solids: readonly WorldSolidMesh[],
  hit: ModelSelectionRef | null,
  pointPx?: Point2D,
): void {
  if (pointPx) {
    const mod = getLoadedWorldView();
    if (mod) probeMeasureUniversalSnap(runtime, solids, mod, pointPx, preferFaceFromHit(hit));
    else scheduleRefSnapPreload();
  } else if (hit === null) {
    clearUniversalSnap();
  }
}

/** Picks the world point under a 2-point Measure click (snapped per the card's chips) and adds it. */
export function pickTwoPointAt(
  runtime: AppRuntime,
  solids: readonly WorldSolidMesh[],
  store: TwoPointStore,
  pointPx: Point2D,
): void {
  const mod = getLoadedWorldView();
  if (!mod) return;
  const { snap } = store.getState();
  const hit = mod.pickSolidElement({
    camera: runtime.store.getCamera(),
    viewport: runtime.getCanvasSize(),
    pointerPx: pointPx,
    solids,
    filters: snapPickFilters(snap),
  });
  const point = resolveTwoPointPickFromSources({
    hit,
    snap,
    gridSizeMm: runtime.snapSettings.getSettings().gridSizeMm,
    solids,
    probeUniversal: () =>
      runtime.snapSettings.getSettings().enabled
        ? probeMeasureUniversalSnap(runtime, solids, mod, pointPx, preferFaceFromHit(hit))
        : null,
  });
  if (point) store.clickPoint(point.pointMm);
}
