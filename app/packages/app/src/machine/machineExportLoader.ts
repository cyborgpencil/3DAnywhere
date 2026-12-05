import type * as MachineExportFeature from './machineExportFeature';

export type MachineExportModule = typeof MachineExportFeature;

export type MachineExportLoader = {
  readonly load: () => Promise<MachineExportModule>;
  readonly getLoaded: () => MachineExportModule | null;
};

/** Caches the dynamic import of the lazy Export for machine G-code chunk. */
export function createMachineExportLoader(
  importer: () => Promise<MachineExportModule>,
): MachineExportLoader {
  let pending: Promise<MachineExportModule> | null = null;
  let loaded: MachineExportModule | null = null;

  const load = (): Promise<MachineExportModule> => {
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

const defaultLoader = createMachineExportLoader(() => import('./machineExportFeature'));

export const loadMachineExportFeature = defaultLoader.load;
export const getLoadedMachineExportFeature = defaultLoader.getLoaded;
