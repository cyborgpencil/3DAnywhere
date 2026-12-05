import type * as HatchFeature from './hatchFeature';

export type HatchFeatureModule = typeof HatchFeature;

export type HatchFeatureLoader = {
  readonly load: () => Promise<HatchFeatureModule>;
  readonly getLoaded: () => HatchFeatureModule | null;
};

/** Caches the dynamic import of the lazy Hatch fill feature chunk. */
export function createHatchFeatureLoader(
  importer: () => Promise<HatchFeatureModule>,
): HatchFeatureLoader {
  let pending: Promise<HatchFeatureModule> | null = null;
  let loaded: HatchFeatureModule | null = null;

  const load = (): Promise<HatchFeatureModule> => {
    if (pending) return pending;
    pending = importer().then(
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
  };

  return {
    load,
    getLoaded: () => loaded,
  };
}

const defaultLoader = createHatchFeatureLoader(() => import('./hatchFeature'));

export const loadHatchFeature = defaultLoader.load;
export const getLoadedHatchFeature = defaultLoader.getLoaded;
