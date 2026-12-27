import { describe, expect, it } from 'vitest';
import {
  applyCaliperCalibrationToCloud,
  computeCaliperScaleFactor,
  measureAngle3D,
  measureCircleFrom3Points,
  measureDistance3D,
  measurePointToScanGap,
  measureScanGap,
  pickScanSurfacePoint,
} from './scanMeasure';
import { buildPointCloudData } from './scanParsers';
import type { ScanMeshData } from './scanTypes';

function makeBoxMesh(minX: number, maxX: number, sizeYZ = 10): ScanMeshData {
  const h = sizeYZ * 0.5;
  const positions = new Float32Array([
    minX,
    -h,
    -h,
    maxX,
    -h,
    -h,
    maxX,
    h,
    -h,
    minX,
    h,
    -h,
    minX,
    -h,
    h,
    maxX,
    -h,
    h,
    maxX,
    h,
    h,
    minX,
    h,
    h,
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2,
    6, 1, 6, 5,
  ]);
  return { positions, indices };
}

describe('scanMeasure (F3.5 distance, angle, radius/dia, gap & caliper calibration)', () => {
  it('measures 3D distance, angle, and 3-point bore circumcircle diameter', () => {
    const dist = measureDistance3D({ x: 0, y: 0, z: 0 }, { x: 3, y: 4, z: 0 });
    expect(dist.distanceMm).toBeCloseTo(5, 5);
    expect(dist.midpointMm).toEqual({ x: 1.5, y: 2, z: 0 });

    const ang = measureAngle3D({ x: 10, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 10, z: 0 });
    expect(ang.angleDeg).toBeCloseTo(90, 4);
    expect(ang.supplementDeg).toBeCloseTo(90, 4);

    // 3 points on an 8 mm radius (16 mm dia) bore rim.
    const circ = measureCircleFrom3Points(
      { x: 8, y: 0, z: 10 },
      { x: -8, y: 0, z: 10 },
      { x: 0, y: 8, z: 10 },
    );
    expect(circ.radiusMm).toBeCloseTo(8, 4);
    expect(circ.diameterMm).toBeCloseTo(16, 4);
    expect(circ.centerMm.z).toBeCloseTo(10, 4);

    expect(() =>
      measureCircleFrom3Points({ x: 0, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }),
    ).toThrow(/collinear/i);
  });

  it('picks mesh surface points and measures BVH min gap between two separated scans', () => {
    const meshA = makeBoxMesh(0, 10, 10);
    const meshB = makeBoxMesh(15, 25, 10); // Exact 5 mm gap along X.
    const cloudA = buildPointCloudData(meshA.positions, undefined, undefined, meshA);
    const cloudB = buildPointCloudData(meshB.positions, undefined, undefined, meshB);

    const hit = pickScanSurfacePoint(
      cloudA,
      undefined,
      { x: 5, y: 0, z: 30 },
      { x: 0, y: 0, z: -1 },
    );
    expect(hit).not.toBeNull();
    expect(hit?.hitKind).toBe('mesh');
    expect(hit?.pointWorldMm.z).toBeCloseTo(5, 4);

    const ptGap = measurePointToScanGap({ x: 12, y: 0, z: 0 }, cloudB);
    expect(ptGap.distanceMm).toBeCloseTo(3, 4);

    const gap = measureScanGap(cloudA, undefined, cloudB, undefined);
    expect(gap.minGapMm).toBeCloseTo(5, 4);
    expect(gap.pointAMm.x).toBeCloseTo(10, 4);
    expect(gap.pointBMm.x).toBeCloseTo(15, 4);
  });

  it('computes caliper calibration scale factor and rescales cloud without mutating original', () => {
    const { factor, deltaPct } = computeCaliperScaleFactor(20, 25);
    expect(factor).toBeCloseTo(1.25, 5);
    expect(deltaPct).toBeCloseTo(25, 4);

    const mesh = makeBoxMesh(0, 20, 10);
    const origCloud = buildPointCloudData(mesh.positions, undefined, undefined, mesh);
    const scaled = applyCaliperCalibrationToCloud(origCloud, factor);
    expect(scaled.boundsMm.maxX).toBeCloseTo(25, 4);
    expect(origCloud.boundsMm.maxX).toBeCloseTo(20, 4); // Original untouched.
  });
});
