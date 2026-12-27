// @vitest-environment jsdom
import {
  addMeshBodyCommand,
  addScanNodeCommand,
  createDocument,
  createDocumentStore,
  setScanReferenceVisibilityInPartCommand,
  upsertScanReFeatureCommand,
  upsertScanSelectionCommand,
  type ScanNode,
} from '@3da/core';
import { parseStl, parseThreeMf, unpackProjectArchive } from '@3da/io';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppRuntime } from '../runtime';
import { buildFileMenu } from './fileMenuBuilder';
import { loadFileTransfer } from './fileTransferLoader';
import {
  SHARE_SHEET_UNAVAILABLE_MSG,
  createShareSheetDriveHandler,
  createShareSheetMoreHandler,
  prepareShareSheetPayload,
  type PreparedShareEntry,
} from './shareSheetActions';
import {
  GOOGLE_DRIVE_UPLOAD_URL,
  buildProjectArchive,
  clearStepExportCacheForTests,
  exportMeshFile,
  exportProjectArchive,
  exportStepFile,
  prewarmStepExport,
  saveMeshToGoogleDrive,
  saveProjectToGoogleDrive,
  saveStepToGoogleDrive,
  shareProjectOrLink,
  stripReferenceScansFromDocument,
} from './fileTransfer';

const CHROMIUM_ALLOWED_MIMES: Record<string, string> = {
  '.txt': 'text/plain',
  '.svg': 'image/svg+xml',
  '.csv': 'text/csv',
  '.pdf': 'application/pdf',
};

function chromiumCanShare(data?: ShareData): boolean {
  // Real Chromium returns true for any non-empty file array, even disallowed CAD types.
  return Array.isArray(data?.files) && data.files.length > 0;
}

function isAllowlistedByChromium(file: File): boolean {
  const lower = file.name.toLowerCase();
  const dot = lower.lastIndexOf('.');
  return dot >= 0 && CHROMIUM_ALLOWED_MIMES[lower.slice(dot)] === file.type;
}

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
  const exportStepSpy = vi.fn(() =>
    Promise.resolve({
      bytes: new TextEncoder().encode('ISO-10303-21;\nEND-ISO-10303-21;'),
    }),
  );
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
          exportStep: exportStepSpy,
        },
      },
    },
  } as unknown as AppRuntime;
  return { runtime, markExported, dismissNotice, exportStepSpy };
}

describe('fileTransfer Share integration (Chromium allowlist)', () => {
  const originalCanShare = Object.getOwnPropertyDescriptor(navigator, 'canShare');
  const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share');
  const originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  const clickSpy = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => undefined);

  afterEach(() => {
    clearStepExportCacheForTests();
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
    canShareImpl: (data?: ShareData) => boolean = chromiumCanShare,
  ): ReturnType<typeof vi.fn<(data?: ShareData) => Promise<void>>> {
    const shareFn = vi.fn(impl);
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: vi.fn(canShareImpl),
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

  it('shares STL as .stl.txt preserving Lay flat ON and OFF unchanged bytes', async () => {
    const { runtime } = makeStubRuntime();
    const showToast = vi.fn();
    const shareFn = installShareMock(() => Promise.resolve());

    await exportMeshFile(runtime, showToast, 'stl', { layFlat: true, share: true });
    const flatFile = shareFn.mock.calls[0]?.[0]?.files?.[0];
    if (!flatFile) throw new Error('Expected flat STL .txt File');
    expect(flatFile.name).toMatch(/\.stl\.txt$/);
    expect(flatFile.type).toBe('text/plain');
    expect(shareFn.mock.calls[0]?.[0]).not.toHaveProperty('url');
    const flatStl = parseStl(new Uint8Array(await flatFile.arrayBuffer()));
    const flatExtents = zExtents(flatStl.positionsMm);
    expect(flatExtents.minZ).toBeCloseTo(0, 2);
    expect(flatExtents.spanZ).toBeCloseTo(20, 2);
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Shared .*\.stl as \.txt \(laid flat\) — rename after saving/),
    );

    await exportMeshFile(runtime, showToast, 'stl', { layFlat: false, share: true });
    const uprightFile = shareFn.mock.calls[1]?.[0]?.files?.[0];
    if (!uprightFile) throw new Error('Expected upright STL .txt File');
    expect(uprightFile.name).toMatch(/\.stl\.txt$/);
    expect(uprightFile.type).toBe('text/plain');
    const uprightStl = parseStl(new Uint8Array(await uprightFile.arrayBuffer()));
    expect(zExtents(uprightStl.positionsMm).spanZ).toBeCloseTo(60, 2);
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Shared .*\.stl as \.txt — rename after saving/),
    );
  });

  it('shares 3MF and STEP as .txt and preserves tap gesture synchronously when STEP is prewarmed', async () => {
    const { runtime, exportStepSpy } = makeStubRuntime();
    const showToast = vi.fn();
    const shareFn = installShareMock(() => Promise.resolve());

    await exportMeshFile(runtime, showToast, '3mf', { layFlat: true, share: true });
    const mfFile = shareFn.mock.calls[0]?.[0]?.files?.[0];
    if (!mfFile) throw new Error('Expected 3MF .txt File');
    expect(mfFile.name).toMatch(/\.3mf\.txt$/);
    expect(mfFile.type).toBe('text/plain');
    const parsed3mf = parseThreeMf(new Uint8Array(await mfFile.arrayBuffer()));
    expect(zExtents(parsed3mf.positionsMm).spanZ).toBeCloseTo(20, 2);
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Shared .*\.3mf as \.txt \(laid flat\)/),
    );

    // Prewarm STEP export, then confirm exportStepFile(..., { share: true }) invokes navigator.share synchronously.
    prewarmStepExport(runtime);
    await Promise.resolve();
    await Promise.resolve();
    expect(exportStepSpy).toHaveBeenCalledTimes(1);

    const stepPromise = exportStepFile(runtime, showToast, { share: true });
    expect(shareFn).toHaveBeenCalledTimes(2);
    await stepPromise;

    const stepFile = shareFn.mock.calls[1]?.[0]?.files?.[0];
    if (!stepFile) throw new Error('Expected STEP .txt File');
    expect(stepFile.name).toMatch(/\.step\.txt$/);
    expect(stepFile.type).toBe('text/plain');
    expect(await stepFile.text()).toContain('ISO-10303-21');
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Shared .*\.step as \.txt — rename after saving/),
    );
  });

  it('handles .3da share as .3da.txt, silent AbortError cancel, and unavailable without downloading', async () => {
    const { runtime, markExported, dismissNotice } = makeStubRuntime();
    const showToast = vi.fn();
    const shareFn = installShareMock(() => Promise.resolve());

    expect(await exportProjectArchive(runtime, showToast, true)).toBe('shared-txt');
    expect(shareFn.mock.calls[0]?.[0]?.files?.[0]?.name).toMatch(/\.3da\.txt$/);
    expect(shareFn.mock.calls[0]?.[0]?.files?.[0]?.type).toBe('text/plain');
    expect(markExported).toHaveBeenCalledTimes(1);
    expect(dismissNotice).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Shared .*\.3da as \.txt — rename after saving/),
    );

    markExported.mockClear();
    showToast.mockClear();
    installShareMock(() => Promise.reject(new DOMException('Cancelled', 'AbortError')));
    expect(await exportProjectArchive(runtime, showToast, true)).toBe('aborted');
    expect(markExported).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();

    installShareMock(
      () => Promise.resolve(),
      () => false,
    );
    expect(await exportProjectArchive(runtime, showToast, true)).toBe('unavailable');
    expect(markExported).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenLastCalledWith(SHARE_SHEET_UNAVAILABLE_MSG, 'warn');
  });

  it('returns unavailable without downloading on permission-denied and calls navigator.share synchronously when preloaded', async () => {
    const { runtime, markExported } = makeStubRuntime();
    const showToast = vi.fn();
    const shareFn = installShareMock(() =>
      Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
    );

    expect(await exportMeshFile(runtime, showToast, 'stl', { layFlat: true, share: true })).toBe(
      'unavailable',
    );
    expect(clickSpy).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenLastCalledWith(SHARE_SHEET_UNAVAILABLE_MSG, 'warn');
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
    expect(syncShareFn.mock.calls[0]?.[0]?.files?.[0]?.name).toMatch(/\.stl\.txt$/);
    expect(shareFn).toHaveBeenCalledTimes(1);
    expect(markExported).not.toHaveBeenCalled();
  });

  it('saves locally and opens Google Drive tab for desktop Drive helpers', async () => {
    const { runtime, markExported, dismissNotice } = makeStubRuntime();
    const showToast = vi.fn();
    installShareMock(
      () => Promise.resolve(),
      () => false,
    );
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);

    expect(await saveProjectToGoogleDrive(runtime, showToast)).toBe(true);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith(GOOGLE_DRIVE_UPLOAD_URL, '_blank', 'noopener,noreferrer');
    expect(markExported).toHaveBeenCalledTimes(1);
    expect(dismissNotice).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Saved .*\.3da — upload it in Google Drive$/),
    );

    expect(saveMeshToGoogleDrive(runtime, showToast, 'stl', { layFlat: true })).toBe(true);
    expect(clickSpy).toHaveBeenCalledTimes(2);
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Saved .*\.stl \(laid flat\) — upload it in Google Drive$/),
    );

    expect(await saveStepToGoogleDrive(runtime, showToast)).toBe(true);
    expect(clickSpy).toHaveBeenCalledTimes(3);
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Saved .*\.step — upload it in Google Drive$/),
    );
    openSpy.mockRestore();
  });

  it('shares OBJ and GLB as .txt and routes shareProjectOrLink to .3da.txt file share under Chromium allowlist', async () => {
    const { runtime } = makeStubRuntime();
    const showToast = vi.fn();
    const shareFn = installShareMock(() => Promise.resolve());

    await exportMeshFile(runtime, showToast, 'obj', { share: true });
    const objFile = shareFn.mock.calls[0]?.[0]?.files?.[0];
    if (!objFile) throw new Error('Expected OBJ .txt File');
    expect(objFile.name).toMatch(/\.obj\.txt$/);
    expect(objFile.type).toBe('text/plain');
    expect(await objFile.text()).toContain('v ');
    expect(showToast).toHaveBeenLastCalledWith(expect.stringMatching(/^Shared .*\.obj as \.txt/));

    await exportMeshFile(runtime, showToast, 'glb', { share: true });
    const glbFile = shareFn.mock.calls[1]?.[0]?.files?.[0];
    if (!glbFile) throw new Error('Expected GLB .txt File');
    expect(glbFile.name).toMatch(/\.glb\.txt$/);
    expect(glbFile.type).toBe('text/plain');
    expect(new DataView(await glbFile.arrayBuffer()).getUint32(0, true)).toBe(0x46546c67);
    expect(showToast).toHaveBeenLastCalledWith(expect.stringMatching(/^Shared .*\.glb as \.txt/));

    // shareProjectOrLink uses isFileShareSupported -> shares .3da.txt with files, never url.
    await shareProjectOrLink(runtime, showToast);
    const projectPayload = shareFn.mock.calls[2]?.[0];
    expect(projectPayload).not.toHaveProperty('url');
    expect(projectPayload?.files?.[0]?.name).toMatch(/\.3da\.txt$/);
    expect(projectPayload?.files?.[0]?.type).toBe('text/plain');
    expect(projectPayload?.files?.[0]?.name.toLowerCase()).not.toMatch(/\.zip$/);

    // When file share is unsupported, falls back to link share.
    const linkShare = installShareMock(
      () => Promise.resolve(),
      () => false,
    );
    await shareProjectOrLink(runtime, showToast, { url: 'https://3danywhere.vercel.app' });
    expect(linkShare.mock.calls[0]?.[0]).toMatchObject({ url: 'https://3danywhere.vercel.app' });
    expect(linkShare.mock.calls[0]?.[0]?.files).toBeUndefined();
  });

  it('pre-builds Share sheet payloads and handles Drive fallback + non-circular More errors synchronously', async () => {
    const { runtime } = makeStubRuntime();
    const showToast = vi.fn();
    const setShareSheetTarget = vi.fn();
    const preparedShareRef: { current: PreparedShareEntry | null } = { current: null };

    await prepareShareSheetPayload({
      runtime,
      target: 'stl',
      layFlatExport: true,
      preserveAssemblyExport: false,
      preparedShareRef,
    });
    expect(preparedShareRef.current?.file.name).toMatch(/\.stl$/);
    expect(preparedShareRef.current?.txtFile?.name).toMatch(/\.stl\.txt$/);
    expect(preparedShareRef.current?.txtFile?.type).toBe('text/plain');

    // Allowlisted Chromium share succeeds synchronously with .stl.txt on the first and only call.
    let tapConsumed = false;
    const allowShare = installShareMock((data) => {
      if (tapConsumed) {
        return Promise.reject(
          new DOMException('Must be handling a user gesture', 'NotAllowedError'),
        );
      }
      tapConsumed = true;
      const files = data?.files ?? [];
      if (!files.every(isAllowlistedByChromium)) {
        return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      }
      return Promise.resolve();
    });

    const onDriveOk = createShareSheetDriveHandler({
      target: 'stl',
      layFlatExport: true,
      preserveAssemblyExport: false,
      preparedShareRef,
      setShareSheetTarget,
      runtime,
      showToast,
    });
    onDriveOk();
    expect(allowShare).toHaveBeenCalledTimes(1);
    expect(allowShare.mock.calls[0]?.[0]?.files?.[0]?.name).toMatch(/\.stl\.txt$/);
    const flush = async (): Promise<void> => {
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    };
    await flush();
    expect(setShareSheetTarget).toHaveBeenCalledWith(null);
    expect(clickSpy).not.toHaveBeenCalled();

    // When NotAllowedError rejects Google Drive share, save locally + open Drive tab (no orange warning).
    setShareSheetTarget.mockClear();
    showToast.mockClear();
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    const deniedShare = installShareMock(() =>
      Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
    );
    onDriveOk();
    expect(deniedShare).toHaveBeenCalledTimes(1);
    await flush();
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith(GOOGLE_DRIVE_UPLOAD_URL, '_blank', 'noopener,noreferrer');
    expect(setShareSheetTarget).toHaveBeenCalledWith(null);
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Saved .*\.stl \(laid flat\) — upload it in Google Drive$/),
    );
    openSpy.mockRestore();

    // When NotAllowedError rejects More, keep sheet open, do not download, and show non-circular warning.
    setShareSheetTarget.mockClear();
    showToast.mockClear();
    clickSpy.mockClear();
    const onMore = createShareSheetMoreHandler({
      target: 'stl',
      layFlatExport: true,
      preserveAssemblyExport: false,
      preparedShareRef,
      setShareSheetTarget,
      runtime,
      showToast,
      run: (work) => {
        void work();
      },
    });
    onMore();
    expect(deniedShare).toHaveBeenCalledTimes(2);
    await flush();
    expect(clickSpy).not.toHaveBeenCalled();
    expect(setShareSheetTarget).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenLastCalledWith(SHARE_SHEET_UNAVAILABLE_MSG, 'warn');

    // AbortError stays quiet on both More and Google Drive and leaves sheet open.
    showToast.mockClear();
    installShareMock(() => Promise.reject(new DOMException('Canceled', 'AbortError')));
    onMore();
    await flush();
    expect(showToast).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
    expect(setShareSheetTarget).not.toHaveBeenCalled();
  });

  it('strips reference scans and selections from shared .3da archives by default while keeping local backup intact', async () => {
    const { runtime } = makeStubRuntime();
    const store = runtime.store;
    const compId = store.getDocument().activeComponentId;
    const scanNode: ScanNode = {
      id: 'scan-priv-1',
      kind: 'scan',
      name: 'Scan 1 — private',
      fileName: 'private.stl',
      parentId: compId,
      visible: true,
      locked: false,
      format: 'stl',
      sourceUnits: 'mm',
      pointCount: 10,
      displayedPointCount: 10,
      hasNormals: false,
      hasColors: false,
      triangleCount: 4,
      boundsMm: { minX: 0, minY: 0, minZ: 0, maxX: 10, maxY: 10, maxZ: 10 },
      cropBoxMm: null,
      outlierSigma: null,
      decimationTargetFaces: null,
      reconstructed: true,
      byteLength: 12,
    };
    store.dispatch(addScanNodeCommand(scanNode));
    store.dispatch(setScanReferenceVisibilityInPartCommand(true));
    store.dispatch(
      upsertScanSelectionCommand({
        id: 'sel-priv',
        scanId: 'scan-priv-1',
        name: 'Private area',
        meshRevision: 1,
        triangleIndices: [0, 1],
      }),
    );
    store.dispatch(
      upsertScanReFeatureCommand({
        id: 're-priv',
        kind: 'datum-plane',
        name: 'Scan datum',
        scanId: 'scan-priv-1',
        suppressed: false,
        params: {},
      }),
    );

    const strippedDoc = stripReferenceScansFromDocument(store.getDocument());
    expect(strippedDoc.nodes['scan-priv-1']).toBeUndefined();
    const strippedComp = strippedDoc.nodes[compId];
    expect(
      strippedComp?.kind === 'component' && !strippedComp.childIds.includes('scan-priv-1'),
    ).toBe(true);
    expect(strippedDoc.scanRe?.selections).toEqual([]);
    expect(strippedDoc.scanRe?.features).toEqual([]);

    const sharedBytes = new Uint8Array(
      await buildProjectArchive(runtime, { includeReferenceScans: false }).arrayBuffer(),
    );
    const sharedArchive = unpackProjectArchive(sharedBytes);
    expect(sharedArchive.document.nodes['scan-priv-1']).toBeUndefined();
    expect(Object.keys(sharedArchive.attachments).filter((k) => k.startsWith('scans/'))).toEqual(
      [],
    );

    const localBackupBytes = new Uint8Array(
      await buildProjectArchive(runtime, { includeReferenceScans: true }).arrayBuffer(),
    );
    const localArchive = unpackProjectArchive(localBackupBytes);
    expect(localArchive.document.nodes['scan-priv-1']).toBeDefined();
  });

  it('warns clearly when STEP export encounters mesh-only bodies (mixed or mesh-only project)', async () => {
    const { runtime } = makeStubRuntime();
    const showToast = vi.fn();
    installShareMock(() => Promise.resolve());
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);

    runtime.store.dispatch(
      addMeshBodyCommand({
        id: 'mesh-hybrid-1',
        kind: 'body',
        name: 'Hybrid Subtract (Mesh)',
        parentId: runtime.store.getDocument().activeComponentId,
        visible: true,
        locked: false,
        geometry: 'mesh',
        meshRef: { id: 'mref-1', version: 1 },
        sourceKind: 'converted',
        sourceFeatureId: null,
      }),
    );

    // Mixed B-rep + mesh-only: exports solids and warns clearly about skipped mesh body.
    expect(await exportStepFile(runtime, showToast)).toBe('exported');
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/STEP skipped 1 mesh-only body.*Hybrid Subtract \(Mesh\).*STL or 3MF/i),
      'warn',
    );

    // Share with mixed project also surfaces the mesh-only warning.
    showToast.mockClear();
    await exportStepFile(runtime, showToast, { share: true });
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/STEP skipped 1 mesh-only body.*STL or 3MF/i),
      'warn',
    );

    // Drive save with mixed project also surfaces the mesh-only warning.
    showToast.mockClear();
    expect(await saveStepToGoogleDrive(runtime, showToast)).toBe(true);
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/STEP skipped 1 mesh-only body.*STL or 3MF/i),
      'warn',
    );

    // Mesh-only project (no B-rep solids): blocks STEP export with clear message.
    const meshOnlyRuntime = makeStubRuntime().runtime;
    vi.spyOn(meshOnlyRuntime.model.rebuild, 'getMeshes').mockReturnValue([]);
    meshOnlyRuntime.store.dispatch(
      addMeshBodyCommand({
        id: 'mesh-only-1',
        kind: 'body',
        name: 'Pad Result (Mesh)',
        parentId: meshOnlyRuntime.store.getDocument().activeComponentId,
        visible: true,
        locked: false,
        geometry: 'mesh',
        meshRef: { id: 'mref-2', version: 1 },
        sourceKind: 'converted',
        sourceFeatureId: null,
      }),
    );
    showToast.mockClear();
    expect(await exportStepFile(meshOnlyRuntime, showToast)).toBe('empty');
    expect(showToast).toHaveBeenLastCalledWith(
      expect.stringMatching(/STEP skipped: Pad Result \(Mesh\) is mesh-only.*STL or 3MF/i),
      'warn',
    );
    openSpy.mockRestore();
  });
});
