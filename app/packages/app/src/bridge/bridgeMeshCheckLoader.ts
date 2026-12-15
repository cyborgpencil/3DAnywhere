import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type { BridgePointInMeshFn } from './bridgeMeshCheck';

export type { BridgePointInMeshFn };

const loader = createLazyFeatureLoader<BridgePointInMeshFn>(() =>
  import('./bridgeMeshCheck').then((mod) => mod.checkBridgePointOnOrInsideMesh),
);

/** Returns the cached geometric Bridge point-in-mesh predicate once loaded, or `null`. */
export const getLoadedBridgeMeshChecker = loader.getLoaded;

/** Lazy-loads exact triangle/interior Bridge endpoint collision detection out of initial entry JS. */
export const loadBridgeMeshChecker = loader.load;
