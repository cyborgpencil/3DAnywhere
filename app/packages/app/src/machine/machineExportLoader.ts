import {
  createLazyFeatureLoader,
  type LazyFeatureLoader,
} from '../featureHost/createLazyFeatureLoader';
import type * as MachineExportFeature from './machineExportFeature';

export type MachineExportModule = typeof MachineExportFeature;
export type MachineExportLoader = LazyFeatureLoader<MachineExportModule>;

/** Caches the dynamic import of the lazy Export for machine G-code chunk. */
export const createMachineExportLoader: (
  importer: () => Promise<MachineExportModule>,
) => MachineExportLoader = createLazyFeatureLoader;

const defaultLoader = createMachineExportLoader(() => import('./machineExportFeature'));

export const loadMachineExportFeature = defaultLoader.load;
export const getLoadedMachineExportFeature = defaultLoader.getLoaded;
