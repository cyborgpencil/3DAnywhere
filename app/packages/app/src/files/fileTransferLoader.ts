import {
  createLazyFeatureLoader,
  type LazyFeatureLoader,
} from '../featureHost/createLazyFeatureLoader';
import type * as FileTransferFeature from './fileTransferFeature';

export type FileTransferModule = typeof FileTransferFeature;
export type FileTransferLoader = LazyFeatureLoader<FileTransferModule>;

export const FILE_TRANSFER_LOAD_ERROR = 'File import/export tools could not be loaded.';

/** Caches the dynamic import of the 3MF/STL/archive transfer chunk and retries on failure. */
export const createFileTransferLoader: (
  importer: () => Promise<FileTransferModule>,
) => FileTransferLoader = createLazyFeatureLoader;

const defaultLoader = createFileTransferLoader(() => import('./fileTransferFeature'));

export const loadFileTransfer = defaultLoader.load;
export const getLoadedFileTransfer = defaultLoader.getLoaded;

/** Loads the file-transfer chunk or throws a user-facing error message on failure. */
export async function requireFileTransfer(
  loader: FileTransferLoader = defaultLoader,
): Promise<FileTransferModule> {
  try {
    return await loader.load();
  } catch {
    throw new Error(FILE_TRANSFER_LOAD_ERROR);
  }
}
