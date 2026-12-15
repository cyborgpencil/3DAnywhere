import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as RefSnapFeature from '../../../features/ref-center-snap/src/index';

export type RefSnapFeatureModule = typeof RefSnapFeature;

const loader = createLazyFeatureLoader<RefSnapFeatureModule>(
  () => import('../../../features/ref-center-snap/src/index'),
);

/** Lazily loads and caches the Universal Reference Autosnap chunk (zero initial-load JS impact). */
export const loadRefSnapFeature = loader.load;
export const getLoadedRefSnapFeature = loader.getLoaded;

export function scheduleRefSnapPreload(): void {
  if (typeof window === 'undefined' || getLoadedRefSnapFeature()) return;
  void loadRefSnapFeature().catch(() => undefined);
}
