// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { addScanNodeCommand, getImageNodes, isNodeInside2DFolder } from '@3da/core';
import { createAppRuntime } from '../runtime';
import { createMeasureHostPorts } from './measureHostPorts';
import type { MeasurePhoto } from '../../../features/measure-mode/src/measureTypes';
import { buildPointCloudData, encodeScanBinary } from '../../../features/scan-mode/src/index';
import { clearScanRegistry, upsertScanRecord } from '../scanMode/scanRegistry';

const photo: MeasurePhoto = {
  width: 200,
  height: 100,
  data: new Uint8ClampedArray(200 * 100 * 4).fill(200),
  label: 'part.png',
};

describe('createMeasureHostPorts', () => {
  it('saves and reloads measurement sets linked to an ImageNode and manages project params', async () => {
    const rt = createAppRuntime();
    rt.resetForTest({ withActiveSketch: false, deterministicIds: true });
    const ports = createMeasureHostPorts({ runtime: rt });

    ports.params.set('Bracket Width', 42.3);
    expect(ports.params.list()).toEqual([{ name: 'bracket_width', valueMm: 42.3 }]);

    const setId = await ports.sets.save({
      id: null,
      name: 'Bracket Set',
      photo,
      calibration: {
        kind: 'two-point',
        mmPerPx: 0.5,
        imageToPlane: null,
        confidenceMm: 0.2,
        label: 'Two points',
      },
      entries: [
        {
          id: 1,
          tool: 'p2p',
          points: [
            { x: 0, y: 0 },
            { x: 80, y: 0 },
          ],
        },
      ],
      unit: 'mm',
      snap: 'off',
    });

    expect(ports.sets.list()).toHaveLength(1);
    expect(getImageNodes(rt.store.getDocument())).toHaveLength(1);

    const loaded = await ports.sets.load(setId);
    expect(loaded?.set.name).toBe('Bracket Set');
    expect(loaded?.photo.width).toBe(200);
  });

  it('sends a 1:1 ImageNode underlay and measured lines into the 2D folder for Draw Mode', async () => {
    const rt = createAppRuntime();
    rt.resetForTest({ withActiveSketch: false, deterministicIds: true });
    const onEnterDrawMode = vi.fn();
    const ports = createMeasureHostPorts({ runtime: rt, onEnterDrawMode });

    const res = await ports.draw.send({
      photo,
      pxPerMm: 2,
      paths: [
        {
          pts: [
            { x: 100, y: 50 },
            { x: 140, y: 50 },
          ],
          closed: false,
        },
      ],
    });
    expect(res.ok).toBe(true);
    expect(onEnterDrawMode).toHaveBeenCalledTimes(1);

    const doc = rt.store.getDocument();
    const imgs = getImageNodes(doc);
    expect(imgs).toHaveLength(1);
    expect(imgs[0]?.mmPerPixel).toBeCloseTo(0.5, 6);

    expect(doc.activeSketchId).not.toBeNull();
    if (doc.activeSketchId) {
      expect(isNodeInside2DFolder(doc, doc.activeSketchId)).toBe(true);
      const sk = doc.nodes[doc.activeSketchId];
      expect(sk?.kind).toBe('sketch');
      if (sk?.kind === 'sketch') {
        const lines = Object.values(sk.entities).filter((e) => e.kind === 'line');
        expect(lines).toHaveLength(1);
      }
    }
  });

  it('lists scan points and uniformly scales a ScanNode 1:1 in one undo step', async () => {
    clearScanRegistry();
    const rt = createAppRuntime();
    rt.resetForTest({ withActiveSketch: false, deterministicIds: true });
    const scanId = rt.nextId();
    const positions = new Float32Array([0, 0, 0, 10, 0, 0, 0, 5, 0]);
    const cloud = buildPointCloudData(positions, undefined, undefined, undefined);
    const bin = encodeScanBinary(cloud);
    upsertScanRecord(scanId, cloud, bin);
    rt.store.dispatch(
      addScanNodeCommand({
        id: scanId,
        kind: 'scan',
        name: 'Part Scan',
        parentId: rt.store.getDocument().activeComponentId,
        visible: true,
        locked: false,
        fileName: 'part.ply',
        format: 'ply',
        sourceUnits: 'mm',
        pointCount: 3,
        displayedPointCount: 3,
        hasNormals: false,
        hasColors: false,
        triangleCount: 0,
        boundsMm: cloud.boundsMm,
        cropBoxMm: cloud.boundsMm,
        outlierSigma: 2,
        decimationTargetFaces: 5000,
        reconstructed: false,
        byteLength: bin.byteLength,
      }),
    );

    const ports = createMeasureHostPorts({ runtime: rt });
    expect(ports.scans.list()).toHaveLength(1);
    const pts = await ports.scans.points(scanId);
    expect(pts?.positions[3]).toBe(10);

    ports.scans.scale(scanId, 2);
    await vi.waitFor(
      () => {
        const n = rt.store.getDocument().nodes[scanId];
        expect(n?.kind === 'scan' ? n.boundsMm.maxX : NaN).toBeCloseTo(20, 5);
      },
      { timeout: 5000, interval: 25 },
    );

    const updated = rt.store.getDocument().nodes[scanId];
    expect(updated?.kind === 'scan' ? updated.boundsMm.maxX : NaN).toBeCloseTo(20, 5);
    clearScanRegistry();
  });
});
