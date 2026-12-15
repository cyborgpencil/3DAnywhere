export type LazyFeatureLoader<T> = {
  readonly load: () => Promise<T>;
  readonly getLoaded: () => T | null;
};

/** Caches the dynamic import of a lazy feature chunk and retries on failure. */
export function createLazyFeatureLoader<T>(importer: () => Promise<T>): LazyFeatureLoader<T> {
  let pending: Promise<T> | null = null;
  let loaded: T | null = null;

  const load = (): Promise<T> => {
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
