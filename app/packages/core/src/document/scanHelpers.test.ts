import { describe, expect, it } from 'vitest';
import {
  addScanNodeCommand,
  assertValidScanNode,
  createDocument,
  createDocumentStore,
  removeScanSelectionCommand,
  setScanReferenceVisibilityInPartCommand,
  updateScanNodeCommand,
  upsertScanReFeatureCommand,
  upsertScanSelectionCommand,
  validateDocumentNodes,
  validateDocumentScanReData,
  type ScanNode,
} from '@3da/core';

function makeScanNode(overrides: Partial<ScanNode> = {}): ScanNode {
  return {
    id: 'scan-1',
    kind: 'scan',
    name: 'Scan 1 — frame',
    fileName: 'frame.stl',
    parentId: 'cmp',
    visible: true,
    locked: false,
    format: 'stl',
    sourceUnits: 'mm',
    scaleFactor: 1,
    pointCount: 100,
    displayedPointCount: 100,
    hasNormals: true,
    hasColors: false,
    triangleCount: 180,
    boundsMm: { minX: -10, minY: -10, minZ: 0, maxX: 10, maxY: 10, maxZ: 20 },
    cropBoxMm: null,
    outlierSigma: null,
    decimationTargetFaces: null,
    reconstructed: true,
    byteLength: 4096,
    colorHex: '#2ec4c6',
    opacity: 0.75,
    transform: {
      positionMm: { x: 1, y: 2, z: 3 },
      rotationDeg: { x: 0, y: 15, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    },
    originalPointCount: 2_500_000,
    originalTriangleCount: 4_000_000,
    originalAttachmentPath: 'scans/scan-1.orig.stl',
    workingAutoSimplified: true,
    ...overrides,
  };
}

describe('scanHelpers Schema 19', () => {
  it('validates STL format and additive layer/transform/original fields', () => {
    const node = makeScanNode();
    expect(() => {
      assertValidScanNode(node);
    }).not.toThrow();
    expect(() => {
      assertValidScanNode(makeScanNode({ colorHex: 'red' }));
    }).toThrow(/hex color/i);
    expect(() => {
      assertValidScanNode(makeScanNode({ opacity: 0.01 }));
    }).toThrow(/opacity/i);
    expect(() => {
      assertValidScanNode(makeScanNode({ scaleFactor: 0 }));
    }).toThrow(/scaleFactor/i);
    expect(() => {
      assertValidScanNode(makeScanNode({ originalAttachmentPath: '../evil.stl' }));
    }).toThrow(/originalAttachmentPath/i);
  });

  it('commits, validates, and undoes scanRe commands cleanly', () => {
    const store = createDocumentStore(createDocument({ name: 'ScanReTest' }));
    const compId = store.getDocument().activeComponentId;
    store.dispatch(addScanNodeCommand(makeScanNode({ parentId: compId })));
    store.dispatch(
      updateScanNodeCommand('scan-1', { locked: true, opacity: 0.5, colorHex: '#ff9f1c' }),
    );
    store.dispatch(setScanReferenceVisibilityInPartCommand(false));
    store.dispatch(
      upsertScanSelectionCommand({
        id: 'sel-1',
        scanId: 'scan-1',
        name: 'Top Face',
        meshRevision: 1,
        triangleIndices: [0, 1, 2],
        colorHex: '#2ec4c6',
      }),
    );
    store.dispatch(
      upsertScanReFeatureCommand({
        id: 'ref-1',
        kind: 'primitive-plane',
        name: 'Base Plane',
        scanId: 'scan-1',
        suppressed: false,
        params: { normalZ: 1 },
      }),
    );

    const doc = store.getDocument();
    expect(() => {
      validateDocumentNodes(doc);
    }).not.toThrow();
    expect(doc.scanRe?.referenceVisibleInPart).toBe(false);
    expect(doc.scanRe?.selections).toHaveLength(1);
    expect(doc.scanRe?.features).toHaveLength(1);

    store.dispatch(removeScanSelectionCommand('sel-1'));
    expect(store.getDocument().scanRe?.selections).toHaveLength(0);
    expect(() => {
      validateDocumentScanReData({
        scanRe: {
          selections: [{ id: '', scanId: 's', name: 'x', meshRevision: 0, triangleIndices: [] }],
        },
      });
    }).toThrow(/invalid id/i);
  });
});
