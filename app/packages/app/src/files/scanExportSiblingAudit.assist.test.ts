// @vitest-environment jsdom
import {
  addMeshBodyCommand,
  addScanNodeCommand,
  createDocument,
  createDocumentStore,
  upsertScanReFeatureCommand,
  upsertScanSelectionCommand,
  type ScanNode,
} from '@3da/core';
import { parseStl, parseThreeMf, unpackProjectArchive } from '@3da/io';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppRuntime } from '../runtime';
import {
  buildMeshExport,
  buildProjectArchive,
  clearStepExportCacheForTests,
  exportMeshFile,
  exportStepFile,
  saveStepToGoogleDrive,
  stripReferenceScansFromDocument,
} from './fileTransfer';
import { setImportedBodies } from './importRegistry';
import { collectVisibleMeshOnlyBodyNames } from './stepExport';

const CHROMIUM_ALLOWED_MIMES: Record<string, string> = {
  '.txt': 'text/plain',
  '.svg': 'image/svg+xml',
  '.csv': 'text/csv',
  '.pdf': 'application/pdf',
};

function installChromiumShareMock(
  onShare: (data: ShareData) => Promise<void> = () => Promise.resolve(),
) {
  const shareSpy = vi.fn((data: ShareData) => {
    const file = data.files?.[0];
    if (file) {
      const lower = file.name.toLowerCase();
      const dot = lower.lastIndexOf('.');
      const ok = dot >= 0 && CHROMIUM_ALLOWED_MIMES[lower.slice(dot)] === file.type;
      if (!ok) {
        return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      }
    }
    return onShare(data);
  });
  Object.defineProperty(navigator, 'canShare', {
    configurable: true,
    value: (data?: ShareData) => Array.isArray(data?.files) && data.files.length > 0,
  });
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: shareSpy,
  });
  return shareSpy;
}

function makeBox(x1: number, y1: number, z1: number) {
  return {
    positionsMm: new Float32Array([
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
    ]),
    indices: new Uint32Array([
      0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3,
      0, 4, 3, 4, 7,
    ]),
  };
}

function makeStubRuntime(withBrep = true) {
  const store = createDocumentStore(createDocument({ name: 'Export Audit' }));
  const box = makeBox(12, 12, 40);
  const runtime = {
    store,
    storage: { markExported: vi.fn(() => Promise.resolve()) },
    workspace: { capture: () => undefined, dismissSchemaMigrationNotice: vi.fn() },
    model: {
      rebuild: {
        getMeshes: () =>
          withBrep
            ? [{ handleId: 'h-brep-1', featureId: 'feat-1', mesh: { ...box, meshVersion: 1 } }]
            : [],
      },
      kernelHandle: {
        init: () => Promise.resolve(),
        getStatus: () => 'ready',
        kernel: {
          exportStep: vi.fn(() =>
            Promise.resolve({
              bytes: new TextEncoder().encode('ISO-10303-21;\nEND-ISO-10303-21;'),
            }),
          ),
        },
      },
    },
  } as unknown as AppRuntime;
  return { runtime, store };
}

function makeScanNode(id: string, parentId: string): ScanNode {
  return {
    id,
    kind: 'scan',
    name: 'Private Ref Scan',
    parentId,
    visible: true,
    locked: false,
    fileName: 'private-ref.stl',
    format: 'stl',
    sourceUnits: 'mm',
    pointCount: 24,
    displayedPointCount: 24,
    hasNormals: false,
    hasColors: false,
    triangleCount: 12,
    boundsMm: { minX: 0, minY: 0, minZ: 0, maxX: 50, maxY: 50, maxZ: 50 },
    cropBoxMm: null,
    outlierSigma: null,
    decimationTargetFaces: null,
    reconstructed: true,
    byteLength: 100,
  };
}

function zMin(positionsMm: Float32Array): number {
  let m = Number.POSITIVE_INFINITY;
  for (let i = 2; i < positionsMm.length; i += 3) {
    const v = positionsMm[i] ?? 0;
    if (v < m) m = v;
  }
  return m;
}

describe('scanExportSiblingAudit (F6.4 export & privacy sibling checks)', () => {
  afterEach(() => {
    setImportedBodies([]);
    clearStepExportCacheForTests();
    vi.restoreAllMocks();
  });

  it('exports finished part only by default (excludes reference ScanNode) and defaults lay-flat ON', async () => {
    const { runtime, store } = makeStubRuntime(true);
    const compId = store.getDocument().activeComponentId;
    store.dispatch(addScanNodeCommand(makeScanNode('scan-ref-1', compId)));
    store.dispatch(
      upsertScanSelectionCommand({
        id: 'sel-ref',
        scanId: 'scan-ref-1',
        name: 'Ref Region',
        meshRevision: 1,
        triangleIndices: [0],
      }),
    );
    store.dispatch(
      upsertScanReFeatureCommand({
        id: 're-ref',
        kind: 'scan-section-slice',
        name: 'Ref Slice',
        scanId: 'scan-ref-1',
        suppressed: false,
        params: { offsetMm: 5 },
      }),
    );

    const stl = buildMeshExport(runtime, 'stl');
    if (!stl) throw new Error('Expected STL export');
    const parsedStl = parseStl(new Uint8Array(await stl.arrayBuffer()));
    // Only the 12-triangle finished part is exported, laid flat onto Z=0.
    expect(parsedStl.triangleCount).toBe(12);
    expect(zMin(parsedStl.positionsMm)).toBeCloseTo(0, 4);

    const tmf = buildMeshExport(runtime, '3mf');
    if (!tmf) throw new Error('Expected 3MF export');
    const parsed3mf = parseThreeMf(new Uint8Array(await tmf.arrayBuffer()));
    expect(parsed3mf.triangleCount).toBe(12);
    expect(zMin(parsed3mf.positionsMm)).toBeCloseTo(0, 4);

    const stripped = stripReferenceScansFromDocument(store.getDocument());
    expect(stripped.nodes['scan-ref-1']).toBeUndefined();
    expect(stripped.scanRe?.selections).toEqual([]);
    expect(stripped.scanRe?.features).toEqual([]);

    const archive = unpackProjectArchive(
      new Uint8Array(
        await buildProjectArchive(runtime, { includeReferenceScans: false }).arrayBuffer(),
      ),
    );
    expect(archive.document.nodes['scan-ref-1']).toBeUndefined();
  });

  it('keeps STEP mesh-only warning consistent across download, share, and Google Drive save', async () => {
    const { runtime, store } = makeStubRuntime(true);
    const showToast = vi.fn();
    const shareSpy = installChromiumShareMock();
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);

    store.dispatch(
      addMeshBodyCommand({
        id: 'mesh-b1',
        kind: 'body',
        name: 'Hybrid Mesh Body',
        parentId: store.getDocument().activeComponentId,
        visible: true,
        locked: false,
        geometry: 'mesh',
        meshRef: { id: 'm-1', version: 1 },
        sourceKind: 'converted',
        sourceFeatureId: null,
      }),
    );

    expect(await exportStepFile(runtime, showToast)).toBe('exported');
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/STEP skipped 1 mesh-only body.*Hybrid Mesh Body/i),
      'warn',
    );

    showToast.mockClear();
    await exportStepFile(runtime, showToast, { share: true });
    // Chromium rejects raw .step so shareExportFile wraps as .txt.
    expect(shareSpy).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/STEP skipped 1 mesh-only body/i),
      'warn',
    );

    showToast.mockClear();
    expect(await saveStepToGoogleDrive(runtime, showToast)).toBe(true);
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/STEP skipped 1 mesh-only body/i),
      'warn',
    );
    openSpy.mockRestore();
  });

  it('documents current gap: collectVisibleMeshOnlyBodyNames omits imported mesh-only bodies', async () => {
    const { runtime, store } = makeStubRuntime(false);
    const showToast = vi.fn();
    const bodyId = 'imp-stl-body';
    store.dispatch(
      addMeshBodyCommand({
        id: bodyId,
        kind: 'body',
        name: 'Imported STL Mesh',
        parentId: store.getDocument().activeComponentId,
        visible: true,
        locked: false,
        geometry: 'mesh',
        sourceKind: 'import',
        sourceFeatureId: null,
      }),
    );
    setImportedBodies([
      {
        bodyId,
        format: 'stl',
        fileName: 'imported.stl',
        mesh: { ...makeBox(10, 10, 10), triangleCount: 12, unitsAssumed: 'mm' },
        sourceBytes: new Uint8Array([1, 2, 3]),
      },
    ]);
    // Confirmed gap: getMeshBodies(doc) requires meshRef != undefined, so imported STL/OBJ/3MF
    // bodies lacking meshRef are silently omitted by collectVisibleMeshOnlyBodyNames().
    expect(collectVisibleMeshOnlyBodyNames(store.getDocument())).toEqual([]);
    expect(await exportMeshFile(runtime, showToast, 'stl', { layFlat: true })).toBe('exported');
  });
});
