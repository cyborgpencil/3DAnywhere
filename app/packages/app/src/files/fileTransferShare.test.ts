// @vitest-environment jsdom
import { createDocument, createDocumentStore } from '@3da/core';
import { parseStl, parseThreeMf } from '@3da/io';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppRuntime } from '../runtime';
import { buildFileMenu } from './fileMenuBuilder';
import { loadFileTransfer } from './fileTransferLoader';
import { exportMeshFile, exportProjectArchive, exportStepFile } from './fileTransfer';

function makeBoxMesh(x1: number, y1: number, z1: number) {
  const positionsMm = new Float32Array([
    0,
    0,
    0,
    x1,
    0,
    0,
    x1,
    y1,
    0,
    0,
    y1,
    0,
    0,
    0,
    z1,
    x1,
    0,
    z1,
    x1,
    y1,
    z1,
    0,
    y1,
    z1,
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0,
    4, 3, 4, 7,
  ]);
  return { positionsMm, indices };
}

function zExtents(positionsMm: Float32Array): { minZ: number; spanZ: number } {
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let i = 2; i < positionsMm.length; i += 3) {
    const z = positionsMm[i] ?? 0;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minZ, spanZ: maxZ - minZ };
}

function makeStubRuntime() {
  const store = createDocumentStore(createDocument());
  const markExported = vi.fn(() => Promise.resolve());
  const dismissNotice = vi.fn();
  const box = makeBoxMesh(20, 20, 60);
  const runtime = {
    store,
    storage: { markExported },
    workspace: {
      capture: () => undefined,
      dismissSchemaMigrationNotice: dismissNotice,
    },
    model: {
      rebuild: {
        getMeshes: () => [{ handleId: 'h-1', mesh: box }],
      },
      kernelHandle: {
        init: () => Promise.resolve(),
        getStatus: () => 'ready',
        kernel: {
          exportStep: () =>
            Promise.resolve({
              bytes: new TextEncoder().encode('ISO-10303-21;\nEND-ISO-10303-21;'),
            }),
        },
      },
    },
  } as unknown as AppRuntime;
  return { runtime, markExported, dismissNotice };
}

describe('fileTransfer Share integration', () => {
  const originalCanShare = Object.getOwnPropertyDescriptor(navigator, 'canShare');
  const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share');
  const originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  const clickSpy = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => undefined);

  afterEach(() => {
    clickSpy.mockClear();
    const restore = (target: object, key: string, desc: PropertyDescriptor | undefined): void => {
      if (desc) Object.defineProperty(target, key, desc);
      else Reflect.deleteProperty(target, key);
    };
    restore(navigator, 'canShare', originalCanShare);
    restore(navigator, 'share', originalShare);
    restore(URL, 'createObjectURL', originalCreateObjectURL);
    restore(URL, 'revokeObjectURL', originalRevokeObjectURL);
  });

  function installShareMock(
    impl: (data?: ShareData) => Promise<void>,
    canShareValue = true,
  ): ReturnType<typeof vi.fn<(data?: ShareData) => Promise<void>>> {
    const shareFn = vi.fn(impl);
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: vi.fn(() => canShareValue),
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: shareFn,
    });
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:mock'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    return shareFn;
  }

  it('shares STL with Lay flat ON and OFF matching Download geometry and reports toast', async () => {
    const { runtime } = makeStubRuntime();
    const showToast = vi.fn();
    const shareFn = installShareMock(() => Promise.resolve());

    await exportMeshFile(runtime, showToast, 'stl', { layFlat: true, share: true });
    const flatFile = shareFn.mock.calls[0]?.[0]?.files?.[0];
    if (!flatFile) throw new Error('Expected flat STL File');
    expect(flatFile.name).toMatch(/\.stl$/);
    expect(flatFile.type).toBe('model/stl');
    const flatStl = parseStl(new Uint8Array(await flatFile.arrayBuffer()));
    const flatExtents = zExtents(flatStl.positionsMm);
    expect(flatExtents.minZ).toBeCloseTo(0, 2);
    expect(flatExtents.spanZ).toBeCloseTo(20, 2);
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Shared .*\.stl \(laid flat\)$/),
    );

    await exportMeshFile(runtime, showToast, 'stl', { layFlat: false, share: true });
    const uprightFile = shareFn.mock.calls[1]?.[0]?.files?.[0];
    if (!uprightFile) throw new Error('Expected upright STL File');
    expect(uprightFile.type).toBe('model/stl');
    const uprightStl = parseStl(new Uint8Array(await uprightFile.arrayBuffer()));
    expect(zExtents(uprightStl.positionsMm).spanZ).toBeCloseTo(60, 2);
    expect(showToast).toHaveBeenLastCalledWith(expect.stringMatching(/^Shared .*\.stl$/));
  });

  it('shares 3MF preserving Lay flat orientation and shares STEP with solid payload', async () => {
    const { runtime } = makeStubRuntime();
    const showToast = vi.fn();
    const shareFn = installShareMock(() => Promise.resolve());

    await exportMeshFile(runtime, showToast, '3mf', { layFlat: true, share: true });
    const mfFile = shareFn.mock.calls[0]?.[0]?.files?.[0];
    if (!mfFile) throw new Error('Expected 3MF File');
    expect(mfFile.name).toMatch(/\.3mf$/);
    expect(mfFile.type).toBe('model/3mf');
    const parsed3mf = parseThreeMf(new Uint8Array(await mfFile.arrayBuffer()));
    expect(zExtents(parsed3mf.positionsMm).spanZ).toBeCloseTo(20, 2);
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Shared .*\.3mf \(laid flat\)$/),
    );

    await exportStepFile(runtime, showToast, { share: true });
    const stepFile = shareFn.mock.calls[1]?.[0]?.files?.[0];
    if (!stepFile) throw new Error('Expected STEP File');
    expect(stepFile.name).toMatch(/\.step$/);
    expect(stepFile.type).toBe('model/step');
    expect(await stepFile.text()).toContain('ISO-10303-21');
    expect(showToast).toHaveBeenLastCalledWith(expect.stringMatching(/^Shared .*\.step$/));
  });

  it('handles .3da share, silent AbortError cancel, and unsupported fallback download', async () => {
    const { runtime, markExported, dismissNotice } = makeStubRuntime();
    const showToast = vi.fn();
    installShareMock(() => Promise.resolve());

    await exportProjectArchive(runtime, showToast, true);
    expect(markExported).toHaveBeenCalledTimes(1);
    expect(dismissNotice).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenLastCalledWith(expect.stringMatching(/^Shared .*\.3da$/));

    markExported.mockClear();
    showToast.mockClear();
    installShareMock(() => Promise.reject(new DOMException('Cancelled', 'AbortError')));
    await exportProjectArchive(runtime, showToast, true);
    expect(markExported).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();

    installShareMock(() => Promise.resolve(), false);
    await exportProjectArchive(runtime, showToast, true);
    expect(markExported).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Share unsupported — downloaded .*\.3da$/),
    );
  });

  it('falls back cleanly without permission-denied toast and calls navigator.share synchronously when preloaded', async () => {
    const { runtime, markExported } = makeStubRuntime();
    const showToast = vi.fn();
    const shareFn = installShareMock(() =>
      Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
    );

    await exportMeshFile(runtime, showToast, 'stl', { layFlat: true, share: true });
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Share unsupported — downloaded .*\.stl \(laid flat\)$/),
    );
    expect(String(showToast.mock.calls.at(-1)?.[0] ?? '').toLowerCase()).not.toContain(
      'permission denied',
    );

    // Preload transfer chunk and confirm Settings/Files menu calls navigator.share synchronously.
    await loadFileTransfer();
    const syncShareFn = installShareMock(() => Promise.resolve());
    const menu = buildFileMenu({
      runtime,
      showToast,
      run: (work, fallback) => {
        void work().catch((error: unknown) => {
          showToast(error instanceof Error ? error.message : fallback, 'warn');
        });
      },
      recent: [],
      snapshots: [],
      onOpenImport: vi.fn(),
      onRenameProject: vi.fn(),
      onDeleteProject: vi.fn(),
      onRestoreSnapshot: vi.fn(),
      onAbout: vi.fn(),
    });
    menu.onShareStl?.();
    expect(syncShareFn).toHaveBeenCalledTimes(1);
    expect(shareFn).toHaveBeenCalledTimes(1);
    expect(markExported).not.toHaveBeenCalled();
  });

  it('shares OBJ and GLB exports and wraps rejected raw STL as .zip for Share', async () => {
    const { runtime } = makeStubRuntime();
    const showToast = vi.fn();
    const shareFn = installShareMock(() => Promise.resolve());

    await exportMeshFile(runtime, showToast, 'obj', { share: true });
    const objFile = shareFn.mock.calls[0]?.[0]?.files?.[0];
    if (!objFile) throw new Error('Expected OBJ File');
    expect(objFile.name).toMatch(/\.obj$/);
    expect(objFile.type).toBe('model/obj');
    expect(await objFile.text()).toContain('v ');
    expect(showToast).toHaveBeenLastCalledWith(expect.stringMatching(/^Shared .*\.obj$/));

    await exportMeshFile(runtime, showToast, 'glb', { share: true });
    const glbFile = shareFn.mock.calls[1]?.[0]?.files?.[0];
    if (!glbFile) throw new Error('Expected GLB File');
    expect(glbFile.name).toMatch(/\.glb$/);
    expect(glbFile.type).toBe('model/gltf-binary');
    expect(new DataView(await glbFile.arrayBuffer()).getUint32(0, true)).toBe(0x46546c67);
    expect(showToast).toHaveBeenLastCalledWith(expect.stringMatching(/^Shared .*\.glb$/));

    const zipOnlyShare = vi.fn<(data?: ShareData) => Promise<void>>(() => Promise.resolve());
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: (data?: ShareData) => data?.files?.[0]?.type === 'application/zip',
    });
    Object.defineProperty(navigator, 'share', { configurable: true, value: zipOnlyShare });
    await exportMeshFile(runtime, showToast, 'stl', { layFlat: true, share: true });
    const wrapped = zipOnlyShare.mock.calls[0]?.[0]?.files?.[0];
    if (!wrapped) throw new Error('Expected wrapped .zip File');
    expect(wrapped.name).toMatch(/\.stl\.zip$/);
    expect(wrapped.type).toBe('application/zip');
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Wrapped .*\.stl as \.zip for Share \(laid flat\)$/),
    );
  });
});
