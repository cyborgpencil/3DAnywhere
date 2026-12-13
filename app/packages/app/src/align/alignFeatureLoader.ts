import type * as AlignFeature from '../../../features/alignment-tools/src/index';

export type AlignFeatureModule = typeof AlignFeature;

let pending: Promise<AlignFeatureModule> | null = null;
let loaded: AlignFeatureModule | null = null;

/** Lazily loads and caches the Alignment Tools feature chunk (zero initial-load impact). */
export function loadAlignFeature(): Promise<AlignFeatureModule> {
  if (loaded) return Promise.resolve(loaded);
  if (pending) return pending;
  pending = import('../../../features/alignment-tools/src/index').then(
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

export function getLoadedAlignFeature(): AlignFeatureModule | null {
  return loaded;
}
