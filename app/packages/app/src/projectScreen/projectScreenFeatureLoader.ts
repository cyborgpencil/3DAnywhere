import type * as ProjectScreenFeatureNs from '../../../features/project-screen/src/index';

export type ProjectScreenFeatureModule = typeof ProjectScreenFeatureNs;

let cached: ProjectScreenFeatureModule | null = null;
let loading: Promise<ProjectScreenFeatureModule> | null = null;

/** Lazily loads the Project Screen chunk (screen, dialog, thumbnail capture) on first use. */
export async function loadProjectScreenFeature(): Promise<ProjectScreenFeatureModule> {
  if (cached) {
    return cached;
  }
  if (!loading) {
    loading = import('../../../features/project-screen/src/index').then((mod) => {
      cached = mod;
      return mod;
    });
  }
  return loading;
}

export function getLoadedProjectScreenFeature(): ProjectScreenFeatureModule | null {
  return cached;
}
