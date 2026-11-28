import type { RawFileBackend } from './types';

export type OpfsFileBackendOptions = {
  readonly rootDirName?: string | undefined;
};

type MovableFileHandle = FileSystemFileHandle & {
  readonly move?:
    ((targetDir: FileSystemDirectoryHandle, newName: string) => Promise<void>) | undefined;
};

function isNotFoundError(error: unknown): boolean {
  return (
    typeof DOMException !== 'undefined' &&
    error instanceof DOMException &&
    error.name === 'NotFoundError'
  );
}

function splitPath(rawPath: string): { readonly dirs: readonly string[]; readonly name: string } {
  const parts = rawPath
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && part !== '.');
  const name = parts[parts.length - 1];
  if (!name) {
    throw new Error(`Invalid storage path: ${rawPath}`);
  }
  return { dirs: parts.slice(0, -1), name };
}

function splitDirPath(rawDirPath: string): readonly string[] {
  return rawDirPath
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && part !== '.');
}

async function resolveDirectory(
  root: FileSystemDirectoryHandle,
  segments: readonly string[],
  create: boolean,
): Promise<FileSystemDirectoryHandle | null> {
  let current = root;
  for (const segment of segments) {
    try {
      current = await current.getDirectoryHandle(segment, { create });
    } catch (error) {
      if (!create && isNotFoundError(error)) {
        return null;
      }
      throw error;
    }
  }
  return current;
}

async function getOpfsAppRoot(rootDirName: string): Promise<FileSystemDirectoryHandle> {
  const opfsRoot = await navigator.storage.getDirectory();
  return opfsRoot.getDirectoryHandle(rootDirName, { create: true });
}

async function readOpfsText(rootDirName: string, rawPath: string): Promise<string | null> {
  const { dirs, name } = splitPath(rawPath);
  const parentDir = await resolveDirectory(await getOpfsAppRoot(rootDirName), dirs, false);
  if (!parentDir) {
    return null;
  }
  try {
    const handle = await parentDir.getFileHandle(name, { create: false });
    return await (await handle.getFile()).text();
  } catch (error) {
    if (isNotFoundError(error)) {
      return null;
    }
    throw error;
  }
}

async function writeOpfsText(rootDirName: string, rawPath: string, content: string): Promise<void> {
  const { dirs, name } = splitPath(rawPath);
  const parentDir = await resolveDirectory(await getOpfsAppRoot(rootDirName), dirs, true);
  if (!parentDir) {
    throw new Error(`Unable to create directory for ${rawPath}`);
  }
  const handle = await parentDir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  try {
    await writable.write(content);
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => undefined);
    throw error;
  }
}

async function replaceOpfsFile(
  rootDirName: string,
  rawTempPath: string,
  rawTargetPath: string,
): Promise<void> {
  const tempParts = splitPath(rawTempPath);
  const targetParts = splitPath(rawTargetPath);
  const appRoot = await getOpfsAppRoot(rootDirName);
  const tempDir = await resolveDirectory(appRoot, tempParts.dirs, false);
  if (!tempDir) {
    throw new Error(`Temp directory not found for ${rawTempPath}`);
  }
  const targetDir = await resolveDirectory(appRoot, targetParts.dirs, true);
  if (!targetDir) {
    throw new Error(`Target directory not found for ${rawTargetPath}`);
  }
  const tempHandle = (await tempDir.getFileHandle(tempParts.name, {
    create: false,
  })) as MovableFileHandle;
  if (typeof tempHandle.move === 'function') {
    await tempHandle.move(targetDir, targetParts.name);
    return;
  }
  const content = await (await tempHandle.getFile()).text();
  const targetHandle = await targetDir.getFileHandle(targetParts.name, { create: true });
  const writable = await targetHandle.createWritable();
  try {
    await writable.write(content);
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => undefined);
    throw error;
  }
  await tempDir.removeEntry(tempParts.name).catch(() => undefined);
}

async function removeOpfsEntry(rootDirName: string, rawPath: string): Promise<void> {
  const { dirs, name } = splitPath(rawPath);
  const parentDir = await resolveDirectory(await getOpfsAppRoot(rootDirName), dirs, false);
  if (!parentDir) {
    return;
  }
  try {
    await parentDir.removeEntry(name);
  } catch (error) {
    if (!isNotFoundError(error)) {
      throw error;
    }
  }
}

async function listOpfsDir(rootDirName: string, rawDirPath: string): Promise<readonly string[]> {
  const dir = await resolveDirectory(
    await getOpfsAppRoot(rootDirName),
    splitDirPath(rawDirPath),
    false,
  );
  if (!dir) {
    return [];
  }
  const iterableDir = dir as FileSystemDirectoryHandle & {
    keys: () => AsyncIterableIterator<string>;
  };
  const names: string[] = [];
  for await (const entryName of iterableDir.keys()) {
    names.push(entryName);
  }
  return names.sort();
}

/** Checks whether the browser supports Origin Private File System (OPFS). */
export function isOpfsSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.storage !== 'undefined' &&
    typeof navigator.storage.getDirectory === 'function'
  );
}

/** Creates an OPFS-backed file store under a dedicated root directory. */
export function createOpfsFileBackend(options?: OpfsFileBackendOptions): RawFileBackend {
  const rootDirName = options?.rootDirName ?? '3da';

  return {
    readText: (rawPath) => readOpfsText(rootDirName, rawPath),
    writeText: (rawPath, content) => writeOpfsText(rootDirName, rawPath, content),
    replace: (rawTempPath, rawTargetPath) =>
      replaceOpfsFile(rootDirName, rawTempPath, rawTargetPath),
    remove: (rawPath) => removeOpfsEntry(rootDirName, rawPath),
    list: (rawDirPath) => listOpfsDir(rootDirName, rawDirPath),
  };
}
