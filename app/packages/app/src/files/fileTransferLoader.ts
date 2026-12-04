import type * as FileTransferFeature from './fileTransferFeature';

export type FileTransferModule = typeof FileTransferFeature;

export type FileTransferLoader = {
  readonly load: () => Promise<FileTransferModule>;
  readonly getLoaded: () => FileTransferModule | null;
};

export const FILE_TRANSFER_LOAD_ERROR = 'File import/export tools could not be loaded.';

/** Caches the dynamic import of the 3MF/STL/archive transfer chunk and retries on failure. */
export function createFileTransferLoader(
  importer: () => Promise<FileTransferModule>,
): FileTransferLoader {
  let pending: Promise<FileTransferModule> | null = null;
  let loaded: FileTransferModule | null = null;

  const load = (): Promise<FileTransferModule> => {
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
