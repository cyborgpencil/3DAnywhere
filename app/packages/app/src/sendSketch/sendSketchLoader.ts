import type * as SendSketchFeature from './sendSketchFeature';

export type SendSketchFeatureModule = typeof SendSketchFeature;

let pending: Promise<SendSketchFeatureModule> | null = null;
let loaded: SendSketchFeatureModule | null = null;

/** Lazily loads the Send Sketch modal and planner chunk once. */
export function loadSendSketchFeature(): Promise<SendSketchFeatureModule> {
  if (pending) return pending;
  pending = import('./sendSketchFeature').then(
    (mod) => {
      loaded = mod;
      return mod;
    },
    (error: unknown) => {
      pending = null;
      throw error;
    },
  );
  return pending;
}

/** Returns the cached Send Sketch chunk when already loaded, otherwise `null`. */
export function getLoadedSendSketchFeature(): SendSketchFeatureModule | null {
  return loaded;
}
