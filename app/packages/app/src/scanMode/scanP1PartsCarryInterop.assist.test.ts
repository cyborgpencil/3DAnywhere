import { describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  addScanNodeCommand,
  createDocument,
  createDocumentStore,
  upsertScanReFeatureCommand,
  type CircularPatternFeature,
  type LinearPatternFeature,
  type MirrorBodyFeature,
  type ScanNode,
  type ShellFeature,
  type SplitFeature,
  type SweepFeature,
  type WorldScanMesh,
} from '@3da/core';
import {
  buildHeatmapOverlayMesh,
  heatmapFingerprint,
} from '../../../render/src/scene/retainedHeatmap';

function makeRefScanNode(parentId: string): ScanNode {
  return {
    id: 'scan-ref-1',
    kind: 'scan',
    name: 'Reference Collar Scan',
    fileName: 'collar.stl',
    parentId,
    visible: true,
    locked: false,
    format: 'stl',
    sourceUnits: 'mm',
    scaleFactor: 1,
    pointCount: 128,
    displayedPointCount: 128,
    hasNormals: true,
    hasColors: false,
    triangleCount: 256,
    boundsMm: { minX: -15, minY: -15, minZ: 0, maxX: 15, maxY: 15, maxZ: 20 },
    cropBoxMm: null,
    outlierSigma: null,
    decimationTargetFaces: null,
    reconstructed: true,
    byteLength: 12884,
    colorHex: '#2ec4c6',
    opacity: 0.75,
    transform: {
      positionMm: { x: 0, y: 0, z: 0 },
      rotationDeg: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    },
    originalPointCount: 128,
    originalTriangleCount: 256,
    originalAttachmentPath: 'scans/scan-ref-1.orig.stl',
    workingAutoSimplified: false,
  };
}

describe('Scan Mode P1 Parts Carry-Over & Heatmap Overlay Invariants', () => {
  it('round-trips native sweep, shell, split, mirror, and pattern features alongside reference scans', () => {
    const store = createDocumentStore(createDocument({ name: 'ScanPartsCarryInterop' }));
    const compId = store.getDocument().activeComponentId;

    const sweep: SweepFeature = {
      id: 'feat-sweep-1',
      name: 'Scan Sweep 1',
      suppressed: false,
      kind: 'sweep',
      profileSketchId: 'sk-prof-1',
      pathSketchId: 'sk-path-1',
      operation: 'new-body',
    };
    const shell: ShellFeature = {
      id: 'feat-shell-1',
      name: 'Scan Shell 1',
      suppressed: false,
      kind: 'shell',
      bodyId: 'feat-sweep-1',
      thicknessMm: 1.5,
      direction: 'inside',
      openFaces: [{ kind: 'face', featureId: 'feat-sweep-1', role: 'top' }],
    };
    const split: SplitFeature = {
      id: 'feat-split-1',
      name: 'Scan Split 1',
      suppressed: false,
      kind: 'split',
      bodyId: 'feat-sweep-1',
      tool: { kind: 'plane', plane: 'XY', offsetMm: 10 },
      keep: 'both',
    };
    const mirror: MirrorBodyFeature = {
      id: 'feat-mirror-1',
      name: 'Scan Mirror 1',
      suppressed: false,
      kind: 'mirror-body',
      bodyId: 'feat-sweep-1',
      plane: { kind: 'base', plane: 'YZ' },
      result: 'new-body',
    };
    const linear: LinearPatternFeature = {
      id: 'feat-lin-1',
      name: 'Scan Linear Pattern 1',
      suppressed: false,
      kind: 'linear-pattern',
      bodyId: 'feat-sweep-1',
      direction: { kind: 'base', axis: 'x' },
      count: 3,
      distanceMode: 'spacing',
      distanceMm: 25,
      result: 'new-bodies',
      targetKind: 'bodies',
      arrangement: 'linear',
    };
    const circular: CircularPatternFeature = {
      id: 'feat-circ-1',
      name: 'Scan Circular Pattern 1',
      suppressed: false,
      kind: 'circular-pattern',
      bodyId: 'feat-sweep-1',
      axis: { kind: 'base', axis: 'z' },
      count: 4,
      totalAngleDeg: 360,
      result: 'new-bodies',
    };

    store.dispatchBatch('Add scan reference and carry-over features', [
      addScanNodeCommand(makeRefScanNode(compId)),
      addFeatureCommand(compId, sweep),
      addFeatureCommand(compId, shell),
      addFeatureCommand(compId, split),
      addFeatureCommand(compId, mirror),
      addFeatureCommand(compId, linear),
      addFeatureCommand(compId, circular),
      upsertScanReFeatureCommand({
        id: 're-sweep-1',
        kind: 'scan-sweep-pipe',
        name: 'Scan Sweep 1',
        scanId: 'scan-ref-1',
        suppressed: false,
        params: { mode: 'native-sweep', featureId: 'feat-sweep-1' },
      }),
    ]);

    const doc = store.getDocument();
    const comp = doc.nodes[compId];
    expect(comp?.kind).toBe('component');
    if (comp?.kind !== 'component') return;
    expect(doc.nodes['scan-ref-1']?.kind).toBe('scan');
    expect(comp.features.map((f) => f.kind)).toEqual([
      'sweep',
      'shell',
      'split',
      'mirror-body',
      'linear-pattern',
      'circular-pattern',
    ]);
    expect(doc.scanRe?.features?.map((f) => f.id)).toEqual(['re-sweep-1']);

    // Undo and redo preserve both the reference scan and all carried Parts features.
    store.undo();
    const undoneComp = store.getDocument().nodes[compId];
    expect(undoneComp?.kind === 'component' ? undoneComp.features.length : -1).toBe(0);
    expect(store.getDocument().nodes['scan-ref-1']).toBeUndefined();

    store.redo();
    const redoneDoc = store.getDocument();
    const redoneComp = redoneDoc.nodes[compId];
    expect(redoneDoc.nodes['scan-ref-1']?.kind).toBe('scan');
    expect(redoneComp?.kind === 'component' ? redoneComp.features.length : -1).toBe(6);
  });

  it('produces distinct fingerprints and valid groups for vertex-colored heatmaps with and without clip planes', () => {
    const base: WorldScanMesh = {
      positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 15, 10, 0, 15, 0, 10, 15]),
      indices: new Uint32Array([0, 1, 2, 3, 4, 5]),
      vertexColors: new Float32Array([
        0.1, 0.4, 0.7, 0.9, 0.9, 0.9, 0.85, 0.37, 0.01, 0.1, 0.4, 0.7, 0.9, 0.9, 0.9, 0.85, 0.37,
        0.01,
      ]),
    };
    const clipped: WorldScanMesh = {
      ...base,
      clipPlane: { axis: 'Z', offsetMm: 10, flip: false },
    };

    const fpBase = heatmapFingerprint(base);
    const fpClipped = heatmapFingerprint(clipped);
    expect(fpBase.length).toBeGreaterThan(0);
    expect(fpClipped.length).toBeGreaterThan(0);
    expect(fpClipped).not.toBe(fpBase);
    expect(heatmapFingerprint(null)).toBe('');

    const grpBase = buildHeatmapOverlayMesh(base);
    expect(grpBase).not.toBeNull();
    expect(grpBase?.name).toBe('scan-heatmap-group');
    expect(grpBase?.children.length).toBe(1);

    const grpClipped = buildHeatmapOverlayMesh(clipped);
    expect(grpClipped).not.toBeNull();
    expect(grpClipped?.children.length).toBe(2);
  });
});
