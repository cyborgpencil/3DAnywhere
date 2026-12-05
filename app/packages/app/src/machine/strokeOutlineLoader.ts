import type * as StrokeOutlineFeature from './strokeOutlineFeature';

export type StrokeOutlineFeatureModule = typeof StrokeOutlineFeature;

export type StrokeOutlineFeatureLoader = {
  readonly load: () => Promise<StrokeOutlineFeatureModule>;
  readonly getLoaded: () => StrokeOutlineFeatureModule | null;
};

/** Caches the dynamic import of the lazy Stroke to outline feature chunk. */
export function createStrokeOutlineFeatureLoader(
  importer: () => Promise<StrokeOutlineFeatureModule>,
): StrokeOutlineFeatureLoader {
  let pending: Promise<StrokeOutlineFeatureModule> | null = null;
  let loaded: StrokeOutlineFeatureModule | null = null;

  const load = (): Promise<StrokeOutlineFeatureModule> => {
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

const defaultLoader = createStrokeOutlineFeatureLoader(() => import('./strokeOutlineFeature'));

export const loadStrokeOutlineFeature = defaultLoader.load;
export const getLoadedStrokeOutlineFeature = defaultLoader.getLoaded;
