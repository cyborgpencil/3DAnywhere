import type * as MaterialsFeatureNs from '../../../features/materials/src/index';

export type MaterialsFeatureModule = typeof MaterialsFeatureNs;

let loadedMaterialsFeature: MaterialsFeatureModule | null = null;
let pendingMaterialsFeature: Promise<MaterialsFeatureModule> | null = null;

export function getLoadedMaterialsFeature(): MaterialsFeatureModule | null {
  return loadedMaterialsFeature;
}

export async function loadMaterialsFeature(): Promise<MaterialsFeatureModule> {
  if (loadedMaterialsFeature) return loadedMaterialsFeature;
  if (!pendingMaterialsFeature) {
    pendingMaterialsFeature = import('../../../features/materials/src/index').then((mod) => {
      loadedMaterialsFeature = mod;
      return mod;
    });
  }
  return pendingMaterialsFeature;
}
