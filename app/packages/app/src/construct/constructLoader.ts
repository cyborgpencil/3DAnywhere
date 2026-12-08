import type * as ConstructFeature from './constructFeature';

export type ConstructFeatureModule = typeof ConstructFeature;

let loadedModule: ConstructFeatureModule | null = null;
let loadingPromise: Promise<ConstructFeatureModule> | null = null;

/** Synchronously returns the construct dialogs chunk once loaded, or null. */
export function getLoadedConstructFeature(): ConstructFeatureModule | null {
  return loadedModule;
}

/** Lazy-loads the AddPlane / AddAxis / AddPoint dialogs chunk on demand. */
export async function loadConstructFeature(): Promise<ConstructFeatureModule> {
  if (loadedModule !== null) return loadedModule;
  loadingPromise ??= import('./constructFeature').then((mod) => {
    loadedModule = mod;
    return mod;
  });
  return loadingPromise;
}
