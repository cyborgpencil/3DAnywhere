import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as SettingsFeatureNs from '../../../features/settings/src/index';

export type SettingsFeatureModule = typeof SettingsFeatureNs;

const loader = createLazyFeatureLoader<SettingsFeatureModule>(
  () => import('../../../features/settings/src/index'),
);

/** Lazily loads the Storage & diagnostics modal chunk only when opened. */
export const loadSettingsFeature = loader.load;
export const getLoadedSettingsFeature = loader.getLoaded;
