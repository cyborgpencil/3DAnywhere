import type { BridgePointInMeshFn } from './bridgeMeshCheck';

export type { BridgePointInMeshFn };

let loadedChecker: BridgePointInMeshFn | null = null;
let pendingLoad: Promise<BridgePointInMeshFn> | null = null;

/** Returns the cached geometric Bridge point-in-mesh predicate once loaded, or `null`. */
export function getLoadedBridgeMeshChecker(): BridgePointInMeshFn | null {
  return loadedChecker;
}

/** Lazy-loads exact triangle/interior Bridge endpoint collision detection out of initial entry JS. */
export function loadBridgeMeshChecker(): Promise<BridgePointInMeshFn> {
  if (loadedChecker) return Promise.resolve(loadedChecker);
  if (pendingLoad) return pendingLoad;
  pendingLoad = import('./bridgeMeshCheck').then(
    (mod) => {
      loadedChecker = mod.checkBridgePointOnOrInsideMesh;
      pendingLoad = null;
      return loadedChecker;
    },
    (err: unknown) => {
      pendingLoad = null;
      throw err;
    },
  );
  return pendingLoad;
}
