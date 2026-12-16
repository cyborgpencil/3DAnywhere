import { describe, expect, it, vi } from 'vitest';
import {
  FILE_TRANSFER_LOAD_ERROR,
  createFileTransferLoader,
  getLoadedFileTransfer,
  loadFileTransfer,
  requireFileTransfer,
  type FileTransferModule,
} from './fileTransferLoader';

describe('fileTransferLoader', () => {
  it('resolves the file-transfer module once and caches the promise across calls', async () => {
    const fakeMod = { importBytes: vi.fn() } as unknown as FileTransferModule;
    let resolveLoad!: (mod: FileTransferModule) => void;
    const importer = vi.fn(
      () =>
        new Promise<FileTransferModule>((resolve) => {
          resolveLoad = resolve;
        }),
    );

    const loader = createFileTransferLoader(importer);
    expect(loader.getLoaded()).toBeNull();

    const p1 = loader.load();
    const p2 = loader.load();
    expect(p1).toBe(p2);
    expect(importer).toHaveBeenCalledTimes(1);

    resolveLoad(fakeMod);
    expect(await p1).toBe(fakeMod);
    expect(await p2).toBe(fakeMod);
    expect(loader.getLoaded()).toBe(fakeMod);

    const p3 = loader.load();
    expect(p3).toBe(p1);
    expect(await p3).toBe(fakeMod);
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it('clears the cached promise on failure so a subsequent load retries', async () => {
    const fakeMod = { importBytes: vi.fn() } as unknown as FileTransferModule;
    const importer = vi
      .fn<() => Promise<FileTransferModule>>()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(fakeMod);

    const loader = createFileTransferLoader(importer);
    await expect(requireFileTransfer(loader)).rejects.toThrow(FILE_TRANSFER_LOAD_ERROR);
    expect(loader.getLoaded()).toBeNull();

    await expect(requireFileTransfer(loader)).resolves.toBe(fakeMod);
    expect(loader.getLoaded()).toBe(fakeMod);
    expect(importer).toHaveBeenCalledTimes(2);
  });

  it('loads and caches the real lazy file-transfer feature module', async () => {
    const p1 = loadFileTransfer();
    const p2 = loadFileTransfer();
    expect(p1).toBe(p2);

    const mod = await p1;
    expect(await p2).toBe(mod);
    expect(getLoadedFileTransfer()).toBe(mod);
    expect(typeof mod.importBytes).toBe('function');
    expect(typeof mod.buildProjectArchive).toBe('function');
    expect(typeof mod.buildMeshExport).toBe('function');
    expect(typeof mod.buildStepExport).toBe('function');
    expect(typeof mod.exportProjectArchive).toBe('function');
    expect(typeof mod.exportMeshFile).toBe('function');
    expect(typeof mod.exportStepFile).toBe('function');
    expect(typeof mod.reloadMeshAttachments).toBe('function');
    expect(typeof mod.inspectImport3dHeader).toBe('function');
  });

  it('persists lay-flat 3D print preference defaulting to true and preserve-assembly defaulting to false', async () => {
    const prefs = await import('./exportPrefs');
    expect(prefs.getLayFlatExportPref()).toBe(true);
    prefs.setLayFlatExportPref(false);
    expect(prefs.getLayFlatExportPref()).toBe(false);
    prefs.setLayFlatExportPref(true);
    expect(prefs.getLayFlatExportPref()).toBe(true);

    expect(prefs.getPreserveAssemblyExportPref()).toBe(false);
    prefs.setPreserveAssemblyExportPref(true);
    expect(prefs.getPreserveAssemblyExportPref()).toBe(true);
    prefs.setPreserveAssemblyExportPref(false);
    expect(prefs.getPreserveAssemblyExportPref()).toBe(false);
  });
});
