import { describe, expect, it } from 'vitest';
import {
  addScanNodeCommand,
  createDocument,
  createDocumentStore,
  setScanReferenceVisibilityInPartCommand,
  upsertScanReFeatureCommand,
  upsertScanSelectionCommand,
  type ScanNode,
} from '@3da/core';
import { packProjectArchive, unpackProjectArchive } from './archive';

describe('project archive ScanNode round-trip', () => {
  it('round-trips Schema 19 multi-scan, original attachments, transforms, selections, and RE features', () => {
    const store = createDocumentStore(createDocument({ name: 'ScanRoundTrip.3da' }));
    const compId = store.getDocument().activeComponentId;
    const scanNode: ScanNode = {
      id: 'scan-1',
      kind: 'scan',
      name: 'BracketScan.stl',
      fileName: 'BracketScan.stl',
      parentId: compId,
      visible: true,
      locked: false,
      format: 'stl',
      sourceUnits: 'mm',
      scaleFactor: 1,
      pointCount: 300,
      displayedPointCount: 300,
      hasNormals: true,
      hasColors: true,
      triangleCount: 200,
      boundsMm: { minX: -24, minY: -24, minZ: 0, maxX: 24, maxY: 24, maxZ: 30 },
      cropBoxMm: null,
      outlierSigma: null,
      decimationTargetFaces: null,
      reconstructed: true,
      byteLength: 16,
      colorHex: '#2ec4c6',
      opacity: 0.8,
      transform: {
        positionMm: { x: 2, y: -3, z: 4 },
        rotationDeg: { x: 0, y: 10, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
      },
      originalPointCount: 2_500_000,
      originalTriangleCount: 4_000_000,
      originalAttachmentPath: 'scans/scan-1.orig.stl',
      workingAutoSimplified: true,
    };
    store.dispatch(addScanNodeCommand(scanNode));
    store.dispatch(setScanReferenceVisibilityInPartCommand(false));
    store.dispatch(
      upsertScanSelectionCommand({
        id: 'sel-1',
        scanId: 'scan-1',
        name: 'Contact region',
        meshRevision: 1,
        triangleIndices: [0, 1, 2],
      }),
    );
    store.dispatch(
      upsertScanReFeatureCommand({
        id: 're-1',
        kind: 'datum-plane',
        name: 'Primary Datum',
        scanId: 'scan-1',
        suppressed: false,
        params: { offsetMm: 0 },
      }),
    );
    const bin = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    const orig = new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2]);
    const packed = packProjectArchive({
      document: store.getDocument(),
      savedAt: 1,
      attachments: {
        'scans/scan-1.bin': bin,
        'scans/scan-1.orig.stl': orig,
      },
    });
    const reopened = unpackProjectArchive(packed);
    expect(reopened.document.nodes['scan-1']).toEqual(scanNode);
    expect(reopened.document.scanRe?.referenceVisibleInPart).toBe(false);
    expect(reopened.document.scanRe?.selections).toHaveLength(1);
    expect(reopened.document.scanRe?.features).toHaveLength(1);
    expect(reopened.attachments['scans/scan-1.bin']).toEqual(bin);
    expect(reopened.attachments['scans/scan-1.orig.stl']).toEqual(orig);
  });
});
