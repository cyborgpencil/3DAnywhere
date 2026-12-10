import type * as MeshModeFeature from './meshModeFeature';

export type MeshModeFeatureModule = typeof MeshModeFeature;

let pending: Promise<MeshModeFeatureModule> | null = null;
let loaded: MeshModeFeatureModule | null = null;

export function getLoadedMeshModeFeature(): MeshModeFeatureModule | null {
  return loaded;
}

/** Lazily loads the Mesh Mode UI & worker-job chunk on first Mesh Mode entry. */
export async function loadMeshModeFeature(): Promise<MeshModeFeatureModule> {
  if (!pending) {
    pending = import('./meshModeFeature').then(
      (mod) => {
        loaded = mod;
        return mod;
      },
      (err: unknown) => {
        pending = null;
        throw err;
      },
    );
  }
  return pending;
}
