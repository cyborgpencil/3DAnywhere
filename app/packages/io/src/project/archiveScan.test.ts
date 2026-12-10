import { describe, expect, it } from 'vitest';
import { addScanNodeCommand, createDocument, createDocumentStore, type ScanNode } from '@3da/core';
import { packProjectArchive, unpackProjectArchive } from './archive';

describe('project archive ScanNode round-trip', () => {
  it('round-trips ScanNode and scans/<id>.bin binary attachments in .3da archives', () => {
    const store = createDocumentStore(createDocument({ name: 'ScanRoundTrip.3da' }));
    const compId = store.getDocument().activeComponentId;
    const scanNode: ScanNode = {
      id: 'scan-1',
      kind: 'scan',
      name: 'BracketScan.ply',
      fileName: 'BracketScan.ply',
      parentId: compId,
      visible: true,
      locked: false,
      format: 'ply',
      sourceUnits: 'mm',
      pointCount: 300,
      displayedPointCount: 300,
      hasNormals: true,
      hasColors: true,
      triangleCount: 0,
      boundsMm: { minX: -24, minY: -24, minZ: 0, maxX: 24, maxY: 24, maxZ: 30 },
      cropBoxMm: null,
      outlierSigma: null,
      decimationTargetFaces: null,
      reconstructed: false,
      byteLength: 16,
    };
    store.dispatch(addScanNodeCommand(scanNode));
    const bin = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    const packed = packProjectArchive({
      document: store.getDocument(),
      savedAt: 1,
      attachments: { 'scans/scan-1.bin': bin },
    });
    const reopened = unpackProjectArchive(packed);
    expect(reopened.document.nodes['scan-1']).toEqual(scanNode);
    expect(reopened.attachments['scans/scan-1.bin']).toEqual(bin);
  });
});
