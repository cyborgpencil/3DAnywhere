import { useEffect, useSyncExternalStore } from 'react';
import type { CameraState, DisplayUnit } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import type {
  UniversalSnapKind,
  UniversalSnapMatch,
} from '../../../features/ref-center-snap/src/types';
import type { AppRuntime } from '../runtime';
import type { WorldViewModule } from '../world/worldViewLoader';
import { getLoadedRefSnapFeature, scheduleRefSnapPreload } from './refSnapLoader';
import { setRefSnapMatch } from './refSnapStore';

export type ProbeUniversalSnapArgs = {
  readonly worldView: WorldViewModule;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly pointerPx: { readonly x: number; readonly y: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly enabled: boolean;
  readonly coarse?: boolean | undefined;
  readonly includeKinds?: ReadonlySet<UniversalSnapKind> | undefined;
  readonly preferHandleIds?: ReadonlySet<string> | undefined;
  readonly preferFace?: { readonly handleId: string; readonly faceId: number } | undefined;
  readonly displayUnit?: DisplayUnit | undefined;
  readonly precision?: number | undefined;
};

/**
 * Probes the lazy Universal Reference Autosnap engine and updates the active reticle store.
 * Returns null without blocking if the snap feature chunk has not loaded yet.
 */
export function probeUniversalSnap(args: ProbeUniversalSnapArgs): UniversalSnapMatch | null {
  if (!args.enabled || args.solids.length === 0) {
    setRefSnapMatch(null);
    return null;
  }
  const mod = getLoadedRefSnapFeature();
  if (!mod) {
    scheduleRefSnapPreload();
    return null;
  }
  let preferFace = args.preferFace;
  if (!preferFace) {
    const faceHit = args.worldView.pickSolidElement({
      camera: args.camera,
      viewport: args.viewport,
      pointerPx: args.pointerPx,
      solids: args.solids,
      filters: { body: false, face: true, edge: false, vertex: false },
    });
    if (faceHit?.kind === 'face' && faceHit.faceId !== undefined) {
      preferFace = { handleId: faceHit.handleId, faceId: faceHit.faceId };
    }
  }
  const match = mod.queryUniversalSnap({
    pointerPx: args.pointerPx,
    solids: args.solids,
    projectWorldToScreen: (pt) =>
      args.worldView.projectWorldToScreen(pt, args.camera, args.viewport),
    enabled: true,
    radiusPx: args.coarse ? mod.TOUCH_SNAP_RADIUS_PX : mod.DESKTOP_SNAP_RADIUS_PX,
    includeKinds: args.includeKinds,
    preferHandleIds: args.preferHandleIds,
    preferFace,
    displayUnit: args.displayUnit,
    precision: args.precision,
    cameraPositionMm: args.camera.position,
    cameraTargetMm: args.camera.target,
  });
  setRefSnapMatch(match);
  return match;
}

/** Clears any currently visible Universal Reference Autosnap reticle and guide lines. */
export function clearUniversalSnap(): void {
  setRefSnapMatch(null);
}

/** Preloads the snap chunk in Part mode and clears active snap overlays when Snap is turned off or in Sketch mode. */
export function usePartUniversalSnapSync(runtime: AppRuntime, isPartMode: boolean): boolean {
  const snapEnabled = useSyncExternalStore(
    runtime.snapSettings.subscribe,
    runtime.snapSettings.getSettings,
  ).enabled;
  useEffect(() => {
    if (isPartMode) scheduleRefSnapPreload();
    else clearUniversalSnap();
  }, [isPartMode]);
  useEffect(() => {
    if (!snapEnabled) clearUniversalSnap();
  }, [snapEnabled]);
  return snapEnabled;
}
