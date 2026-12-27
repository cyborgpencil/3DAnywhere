import { afterEach, describe, expect, it, vi } from 'vitest';
import { addScanNodeCommand, type ScanNode } from '@3da/core';
import { createMemoryProjectStorage } from '@3da/io';
import { buildPointCloudData, encodeScanBinary } from '../../../features/scan-mode/src/index';
import { createMeasureHostPorts } from '../measure/measureHostPorts';
import { createAppRuntime } from '../runtime';
import { clearScanRegistry, getScanRecordForNode, upsertScanRecord } from './scanRegistry';

afterEach(() => {
  clearScanRegistry();
});

function seedScanRuntime(id = 'scan-port-1') {
  const runtime = createAppRuntime({ storage: createMemoryProjectStorage() });
  const compId = runtime.store.getDocument().activeComponentId;
  const positions = new Float32Array([
    0, 0, 0,
    20, 0, 0,
    0, 10, 0,
    0, 0, 12,
  ]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3, 0, 3, 1, 1, 3, 2]);
  const cloud = buildPointCloudData(positions, undefined, undefined, { positions, indices });
  const bin = encodeScanBinary(cloud);
  const node: ScanNode = {
    id,
    kind: 'scan',
    name: 'TestPart.stl',
    fileName: 'TestPart.stl',
    parentId: compId,
    visible: true,
    locked: false,
    format: 'stl',
    sourceUnits: 'mm',
    scaleFactor: 1,
    pointCount: cloud.pointCount,
    displayedPointCount: cloud.pointCount,
    hasNormals: false,
    hasColors: false,
    triangleCount: 4,
    boundsMm: cloud.boundsMm,
    cropBoxMm: cloud.boundsMm,
    outlierSigma: null,
    decimationTargetFaces: null,
    reconstructed: true,
    byteLength: bin.byteLength,
    colorHex: '#2ec4c6',
    opacity: 0.9,
  };
  runtime.store.dispatch(addScanNodeCommand(node));
  upsertScanRecord(id, cloud, bin);
  return { runtime, node };
}

describe('createMeasureHostPorts().scans sibling call-site invariants', () => {
  it('lists seeded scan metadata and scales bounds, cropBox, and registry cloud by 1.05x', async () => {
    const { runtime, node } = seedScanRuntime();
    const ports = createMeasureHostPorts({ runtime });

    const listed = ports.scans.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(node.id);
    expect(listed[0]?.name).toBe('TestPart.stl');

    ports.scans.scale(node.id, 1.05);
    await vi.waitFor(() => {
      const updated = runtime.store.getDocument().nodes[node.id] as ScanNode;
      expect(updated.boundsMm.maxX).toBeCloseTo(21, 4);
    });

    const updated = runtime.store.getDocument().nodes[node.id] as ScanNode;
    expect(updated.boundsMm.maxX).toBeCloseTo(21, 4);
    expect(updated.boundsMm.maxY).toBeCloseTo(10.5, 4);
    expect(updated.boundsMm.maxZ).toBeCloseTo(12.6, 4);
    expect(updated.cropBoxMm?.maxX).toBeCloseTo(21, 4);

    const rec = getScanRecordForNode(updated);
    expect(rec).toBeDefined();
    expect(rec?.cloud.positions[3]).toBeCloseTo(21, 4);
    expect(rec?.cloud.mesh?.positions[3]).toBeCloseTo(21, 4);

    // Scaling dispatch is undoable via runtime.store.undo().
    expect(runtime.store.undo()).toBe('document');
    const undone = runtime.store.getDocument().nodes[node.id] as ScanNode;
    expect(undone.boundsMm.maxX).toBeCloseTo(20, 4);
    expect(undone.boundsMm.maxY).toBeCloseTo(10, 4);
    expect(undone.boundsMm.maxZ).toBeCloseTo(12, 4);
  });

  it('ignores non-positive and non-finite scale factors without mutating scan bounds or cloud', async () => {
    const { runtime, node } = seedScanRuntime('scan-port-guard');
    const ports = createMeasureHostPorts({ runtime });

    ports.scans.scale(node.id, 0);
    ports.scans.scale(node.id, -2);
    ports.scans.scale(node.id, Number.NaN);
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 25));

    const current = runtime.store.getDocument().nodes[node.id] as ScanNode;
    expect(current.boundsMm).toEqual(node.boundsMm);
    expect(current.cropBoxMm).toEqual(node.cropBoxMm);
    const rec = getScanRecordForNode(current);
    expect(rec?.cloud.positions[3]).toBeCloseTo(20, 5);
  });
});
