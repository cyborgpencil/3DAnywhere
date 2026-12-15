import {
  createElement,
  lazy,
  Suspense,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactElement,
} from 'react';
import {
  createLazyFeatureLoader,
  type LazyFeatureLoader,
} from '../featureHost/createLazyFeatureLoader';
import type * as FilletFeature from './filletFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type FilletFeatureModule = typeof FilletFeature;
export type FilletFeatureLoader = LazyFeatureLoader<FilletFeatureModule>;

export const FILLET_FEATURE_IDLE_PRELOAD_DELAY_MS = 1800;

/** Caches the dynamic import of the lazy Fillet / Chamfer feature chunk and retries on failure. */
export const createFilletFeatureLoader: (
  importer: () => Promise<FilletFeatureModule>,
) => FilletFeatureLoader = createLazyFeatureLoader;

const defaultLoader = createFilletFeatureLoader(() => import('./filletFeature'));

export const loadFilletFeature = defaultLoader.load;
export const getLoadedFilletFeature = defaultLoader.getLoaded;

/** Preloads the lazy Fillet / Chamfer chunk once idle with a setTimeout fallback. */
export function scheduleFilletFeaturePreload(
  preload: () => Promise<unknown> = loadFilletFeature,
  delayMs = FILLET_FEATURE_IDLE_PRELOAD_DELAY_MS,
  host: IdlePreloadHost = globalThis,
): () => void {
  return scheduleWorldViewPreload(preload, delayMs, host);
}

type LazyFilletPanelProps = ComponentProps<FilletFeatureModule['FilletPanel']>;

const InnerLazyFilletPanel = lazy(async () => {
  const mod = await loadFilletFeature();
  return { default: mod.FilletPanel as ComponentType<object> };
});

/** Renders FilletPanel without remounting an open card once the lazy chunk arrives. */
export function LazyFilletPanel(props: LazyFilletPanelProps): ReactElement {
  const [eagerMod] = useState<FilletFeatureModule | null>(() => getLoadedFilletFeature());
  if (eagerMod !== null) {
    return createElement(eagerMod.FilletPanel as ComponentType<object>, props);
  }
  return createElement(Suspense, { fallback: null }, createElement(InnerLazyFilletPanel, props));
}
