import type * as RefSnapFeature from '../../../features/ref-center-snap/src/index';

export type RefSnapFeatureModule = typeof RefSnapFeature;

let pending: Promise<RefSnapFeatureModule> | null = null;
let loaded: RefSnapFeatureModule | null = null;

/** Lazily loads and caches the Universal Reference Autosnap chunk (zero initial-load JS impact). */
export function loadRefSnapFeature(): Promise<RefSnapFeatureModule> {
  if (loaded) return Promise.resolve(loaded);
  if (pending) return pending;
  pending = import('../../../features/ref-center-snap/src/index').then(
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

export function getLoadedRefSnapFeature(): RefSnapFeatureModule | null {
  return loaded;
}

export function scheduleRefSnapPreload(): void {
  if (typeof window === 'undefined' || loaded) return;
  void loadRefSnapFeature().catch(() => undefined);
}
