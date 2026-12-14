import type * as Sketch3DFeature from '../../../features/sketch-3d/src/index';

export type Sketch3DFeatureModule = typeof Sketch3DFeature;

let pending: Promise<Sketch3DFeatureModule> | null = null;
let loaded: Sketch3DFeatureModule | null = null;

/** Lazily loads and caches the `features/sketch-3d` module, retrying on failure. */
export function loadSketch3D(): Promise<Sketch3DFeatureModule> {
  if (pending) return pending;
  pending = import('../../../features/sketch-3d/src/index').then(
    (mod) => {
      loaded = mod;
      return mod;
    },
    (err: unknown) => {
      pending = null;
      throw err;
    },
  );
  return pending;
}

/** Synchronously returns the cached `features/sketch-3d` module, or `null` if not yet loaded. */
export function getLoadedSketch3D(): Sketch3DFeatureModule | null {
  return loaded;
}
