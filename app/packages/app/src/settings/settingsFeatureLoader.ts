import type * as SettingsFeatureNs from '../../../features/settings/src/index';

export type SettingsFeatureModule = typeof SettingsFeatureNs;

let cached: SettingsFeatureModule | null = null;
let loading: Promise<SettingsFeatureModule> | null = null;

/** Lazily loads the Storage & diagnostics modal chunk only when opened. */
export async function loadSettingsFeature(): Promise<SettingsFeatureModule> {
  if (cached) {
    return cached;
  }
  if (!loading) {
    loading = import('../../../features/settings/src/index').then((mod) => {
      cached = mod;
      return mod;
    });
  }
  return loading;
}

export function getLoadedSettingsFeature(): SettingsFeatureModule | null {
  return cached;
}
