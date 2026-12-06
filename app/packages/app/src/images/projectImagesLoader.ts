import type * as ProjectImagesFeatureMod from './projectImagesFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type ProjectImagesFeatureModule = typeof ProjectImagesFeatureMod;

export type ProjectImagesLoader = {
  readonly load: () => Promise<ProjectImagesFeatureModule>;
  readonly getLoaded: () => ProjectImagesFeatureModule | null;
};

export const PROJECT_IMAGES_IDLE_PRELOAD_DELAY_MS = 1800;

/** Caches dynamic import of the lazy `project-images` feature chunk and retries on failure. */
export function createProjectImagesLoader(
  importer: () => Promise<ProjectImagesFeatureModule>,
): ProjectImagesLoader {
  let pending: Promise<ProjectImagesFeatureModule> | null = null;
  let loaded: ProjectImagesFeatureModule | null = null;

  const load = (): Promise<ProjectImagesFeatureModule> => {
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

const defaultLoader = createProjectImagesLoader(() => import('./projectImagesFeature'));

export const loadProjectImagesFeature = defaultLoader.load;
export const getLoadedProjectImagesFeature = defaultLoader.getLoaded;

/** Preloads the `project-images` feature chunk when the browser goes idle. */
export function scheduleProjectImagesPreload(
  preload: () => Promise<unknown> = loadProjectImagesFeature,
  delayMs = PROJECT_IMAGES_IDLE_PRELOAD_DELAY_MS,
  host: IdlePreloadHost = globalThis,
): () => void {
  return scheduleWorldViewPreload(preload, delayMs, host);
}
