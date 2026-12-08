import type * as SolidToolsFeature from './solidToolsFeature';

export type SolidToolsFeatureModule = typeof SolidToolsFeature;

let loadedModule: SolidToolsFeatureModule | null = null;
let loadingPromise: Promise<SolidToolsFeatureModule> | null = null;

/** Synchronously returns the solid-tools dialogs chunk once loaded, or null. */
export function getLoadedSolidToolsFeature(): SolidToolsFeatureModule | null {
  return loadedModule;
}

/** Lazy-loads Shell / Draft / Sweep / Loft / CircPattern / MirrorBody / DirectEdit panels. */
export async function loadSolidToolsFeature(): Promise<SolidToolsFeatureModule> {
  if (loadedModule !== null) return loadedModule;
  loadingPromise ??= import('./solidToolsFeature').then((mod) => {
    loadedModule = mod;
    return mod;
  });
  return loadingPromise;
}
