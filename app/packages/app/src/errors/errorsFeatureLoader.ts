import type * as ErrorsFeatureNs from '../../../features/errors/src/index';

export type ErrorsFeatureModule = typeof ErrorsFeatureNs;

let cached: ErrorsFeatureModule | null = null;
let loading: Promise<ErrorsFeatureModule> | null = null;

/** Lazily loads the error/diagnostics UI module only when an error banner or Diagnostics opens. */
export async function loadErrorsFeature(): Promise<ErrorsFeatureModule> {
  if (cached) {
    return cached;
  }
  if (!loading) {
    loading = import('../../../features/errors/src/index').then((mod) => {
      cached = mod;
      return mod;
    });
  }
  return loading;
}

export function getLoadedErrorsFeature(): ErrorsFeatureModule | null {
  return cached;
}
