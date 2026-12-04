import type * as SvgFeature from './svgFeature';

export type SvgFeatureModule = typeof SvgFeature;

export type SvgFeatureLoader = {
  readonly load: () => Promise<SvgFeatureModule>;
  readonly getLoaded: () => SvgFeatureModule | null;
};

/** Caches the dynamic import of the SVG chunk and retries if an import fails. */
export function createSvgFeatureLoader(
  importer: () => Promise<SvgFeatureModule>,
): SvgFeatureLoader {
  let pending: Promise<SvgFeatureModule> | null = null;
  let loaded: SvgFeatureModule | null = null;

  const load = (): Promise<SvgFeatureModule> => {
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

const defaultLoader = createSvgFeatureLoader(() => import('./svgFeature'));

export const loadSvgFeature = defaultLoader.load;
export const getLoadedSvgFeature = defaultLoader.getLoaded;
