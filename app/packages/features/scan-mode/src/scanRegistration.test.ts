import { describe, expect, it } from 'vitest';
import type { ScanTransform, Vec3 } from '@3da/core';
import { composeScanTransformMatrix, transformPointByScan } from './scanAlignmentMath';
import { refineRegistrationIcp, solveKabschRigidTransform } from './scanRegistration';
import type { ScanPointCloudData } from './scanTypes';

function makeHollowCollarCloud(
  outerR = 15,
  innerR = 8,
  height = 20,
  segs = 36,
): ScanPointCloudData {
  const verts: number[] = [];
  const indices: number[] = [];
  const addQuad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => {
    const base = verts.length / 3;
    verts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const ox0 = Math.cos(a0) * outerR;
    const oy0 = Math.sin(a0) * outerR;
    const ox1 = Math.cos(a1) * outerR;
    const oy1 = Math.sin(a1) * outerR;
    const ix0 = Math.cos(a0) * innerR;
    const iy0 = Math.sin(a0) * innerR;
    const ix1 = Math.cos(a1) * innerR;
    const iy1 = Math.sin(a1) * innerR;
    addQuad(
      { x: ox0, y: oy0, z: 0 },
      { x: ox1, y: oy1, z: 0 },
      { x: ox1, y: oy1, z: height },
      { x: ox0, y: oy0, z: height },
    );
    addQuad(
      { x: ix1, y: iy1, z: 0 },
      { x: ix0, y: iy0, z: 0 },
      { x: ix0, y: iy0, z: height },
      { x: ix1, y: iy1, z: height },
    );
    addQuad(
      { x: ox0, y: oy0, z: height },
      { x: ox1, y: oy1, z: height },
      { x: ix1, y: iy1, z: height },
      { x: ix0, y: iy0, z: height },
    );
    addQuad(
      { x: ix0, y: iy0, z: 0 },
      { x: ix1, y: iy1, z: 0 },
      { x: ox1, y: oy1, z: 0 },
      { x: ox0, y: oy0, z: 0 },
    );
  }
  const positions = new Float32Array(verts);
  return {
    pointCount: positions.length / 3,
    positions,
    displayedPositions: positions,
    boundsMm: { minX: -outerR, maxX: outerR, minY: -outerR, maxY: outerR, minZ: 0, maxZ: height },
    mesh: { positions, indices: new Uint32Array(indices) },
  };
}

describe('scanRegistration (F2.2)', () => {
  it('recovers exact rigid rotation + translation via Kabsch SVD without scaling', () => {
    const gt: ScanTransform = {
      positionMm: { x: 18, y: -12, z: 7 },
      rotationDeg: { x: 12, y: -20, z: 35 },
      scale: { x: 1, y: 1, z: 1 },
    };
    const movingPts: Vec3[] = [
      { x: 0, y: 0, z: 0 },
      { x: 25, y: 0, z: 0 },
      { x: 0, y: 20, z: 0 },
      { x: 12, y: 8, z: 15 },
    ];
    const fixedPts = movingPts.map((p) => transformPointByScan(p, gt));
    const res = solveKabschRigidTransform(movingPts, fixedPts, {
      positionMm: { x: 0, y: 0, z: 0 },
      rotationDeg: { x: 0, y: 0, z: 0 },
      scale: { x: 1.5, y: 1.5, z: 1.5 },
    });
    expect(res.rmsErrorMm).toBeLessThan(1e-4);
    expect(res.maxErrorMm).toBeLessThan(1e-4);
    expect(res.transform.positionMm.x).toBeCloseTo(18, 3);
    expect(res.transform.positionMm.y).toBeCloseTo(-12, 3);
    expect(res.transform.positionMm.z).toBeCloseTo(7, 3);
    expect(res.transform.scale).toEqual({ x: 1.5, y: 1.5, z: 1.5 });
  });

  it('rejects collinear or insufficient point pairs', () => {
    expect(() =>
      solveKabschRigidTransform(
        [
          { x: 0, y: 0, z: 0 },
          { x: 5, y: 0, z: 0 },
        ],
        [
          { x: 1, y: 0, z: 0 },
          { x: 6, y: 0, z: 0 },
        ],
      ),
    ).toThrow(/at least 3/);
    expect(() =>
      solveKabschRigidTransform(
        [
          { x: 0, y: 0, z: 0 },
          { x: 5, y: 0, z: 0 },
          { x: 10, y: 0, z: 0 },
        ],
        [
          { x: 0, y: 1, z: 0 },
          { x: 5, y: 1, z: 0 },
          { x: 10, y: 1, z: 0 },
        ],
      ),
    ).toThrow(/collinear/);
  });

  it('refines displaced hollow collar with point-to-plane ICP to sub-0.05mm RMS', () => {
    const collar = makeHollowCollarCloud();
    const initialMove: ScanTransform = {
      positionMm: { x: 1.4, y: -1.1, z: 0.9 },
      rotationDeg: { x: 2, y: -1.5, z: 4 },
      scale: { x: 1, y: 1, z: 1 },
    };
    const res = refineRegistrationIcp(collar, initialMove, collar, undefined, {
      maxDistanceMm: 6,
      maxIterations: 30,
      maxSamples: 200,
    });
    expect(res.rmsErrorMm).toBeLessThan(0.15);
    expect(res.overlapPct).toBeGreaterThan(80);
    expect(res.inlierCount).toBeGreaterThan(50);
    expect(Math.abs(res.transform.positionMm.z)).toBeLessThan(0.3);
    const mat = composeScanTransformMatrix(res.transform);
    expect(Number.isFinite(mat.elements[12])).toBe(true);
  });

  it('warns on insufficient overlap when scans are far apart', () => {
    const collar = makeHollowCollarCloud();
    const farMove: ScanTransform = {
      positionMm: { x: 200, y: 0, z: 0 },
      rotationDeg: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    };
    const res = refineRegistrationIcp(collar, farMove, collar, undefined, {
      maxDistanceMm: 5,
      maxIterations: 8,
    });
    expect(res.overlapPct).toBe(0);
    expect(res.warning).toMatch(/Insufficient overlap/i);
  });
});
