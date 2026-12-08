import type * as CamFeature from './camFeature';

export type CamFeatureModule = typeof CamFeature;

let loadedModule: CamFeatureModule | null = null;
let loadingPromise: Promise<CamFeatureModule> | null = null;

/** Synchronously returns the loaded CAM feature chunk, or null before lazy load completes. */
export function getLoadedCamFeature(): CamFeatureModule | null {
  return loadedModule;
}

/** Lazy-loads the CAM Mode engine, worker launcher, and React panels. */
export async function loadCamFeature(): Promise<CamFeatureModule> {
  if (loadedModule !== null) return loadedModule;
  loadingPromise ??= import('./camFeature').then((mod) => {
    loadedModule = mod;
    return mod;
  });
  return loadingPromise;
}
