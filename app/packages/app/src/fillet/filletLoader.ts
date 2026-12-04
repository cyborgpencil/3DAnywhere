import {
  createElement,
  lazy,
  Suspense,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactElement,
} from 'react';
import type * as FilletFeature from './filletFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type FilletFeatureModule = typeof FilletFeature;

export type FilletFeatureLoader = {
  readonly load: () => Promise<FilletFeatureModule>;
  readonly getLoaded: () => FilletFeatureModule | null;
};

export const FILLET_FEATURE_IDLE_PRELOAD_DELAY_MS = 1800;

/** Caches the dynamic import of the lazy Fillet / Chamfer feature chunk and retries on failure. */
export function createFilletFeatureLoader(
  importer: () => Promise<FilletFeatureModule>,
): FilletFeatureLoader {
  let pending: Promise<FilletFeatureModule> | null = null;
  let loaded: FilletFeatureModule | null = null;

  const load = (): Promise<FilletFeatureModule> => {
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

  return { load, getLoaded: () => loaded };
}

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
