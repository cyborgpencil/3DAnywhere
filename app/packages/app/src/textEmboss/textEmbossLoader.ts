import type * as TextEmbossFeature from './textEmbossFeature';

export type TextEmbossFeatureModule = typeof TextEmbossFeature;

let pending: Promise<TextEmbossFeatureModule> | null = null;
let loaded: TextEmbossFeatureModule | null = null;

/** Dynamically imports and caches the lazy 3D Text / Emboss module (retrying on failure). */
export function loadTextEmbossFeature(): Promise<TextEmbossFeatureModule> {
  if (pending) return pending;
  pending = import('./textEmbossFeature').then(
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

export function getLoadedTextEmbossFeature(): TextEmbossFeatureModule | null {
  return loaded;
}
