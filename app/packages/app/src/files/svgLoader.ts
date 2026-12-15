import {
  createLazyFeatureLoader,
  type LazyFeatureLoader,
} from '../featureHost/createLazyFeatureLoader';
import type * as SvgFeature from './svgFeature';

export type SvgFeatureModule = typeof SvgFeature;
export type SvgFeatureLoader = LazyFeatureLoader<SvgFeatureModule>;

/** Caches the dynamic import of the SVG chunk and retries if an import fails. */
export const createSvgFeatureLoader: (
  importer: () => Promise<SvgFeatureModule>,
) => SvgFeatureLoader = createLazyFeatureLoader;

const defaultLoader = createSvgFeatureLoader(() => import('./svgFeature'));

export const loadSvgFeature = defaultLoader.load;
export const getLoadedSvgFeature = defaultLoader.getLoaded;
