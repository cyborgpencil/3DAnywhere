import { describe, expect, it } from 'vitest';
import { createDocument } from '@3da/core';
import { buildPointCloudData } from './scanParsers';
import {
  adjustSymmetryPlane,
  buildSymmetryDatumPlaneCommands,
  evaluateSymmetryPlane,
  optimizeSymmetryPlane,
  reflectPointAcrossPlane,
  seedSymmetryPlane,
} from './scanSymmetry';

function makeSymmetricCollarCloud(asymBumpMm = 0) {
  const pos: number[] = [];
  const idx: number[] = [];
  const segs = 24;
  const r = 12;
  const h = 16;
  for (let i = 0; i < segs; i += 1) {
    const a = (i / segs) * Math.PI * 2;
    const bump =
      asymBumpMm > 0 && Math.cos(a) > 0.7 && Math.abs(Math.sin(a)) < 0.3 ? asymBumpMm : 0;
    pos.push((r + bump) * Math.cos(a), r * Math.sin(a), 0);
    pos.push((r + bump) * Math.cos(a), r * Math.sin(a), h);
  }
  for (let i = 0; i < segs; i += 1) {
    const a = i * 2;
    const b = ((i + 1) % segs) * 2;
    idx.push(a, b, b + 1, a, b + 1, a + 1);
  }
  return buildPointCloudData(new Float32Array(pos), undefined, undefined, {
    positions: new Float32Array(pos),
    indices: new Uint32Array(idx),
  });
}

describe('scanSymmetry (F2.3)', () => {
  it('seeds X/Y/Z, 3-point, and line symmetry planes and rejects collinear points', () => {
    const cloud = makeSymmetricCollarCloud();
    const px = seedSymmetryPlane(cloud, undefined, { mode: 'X' });
    expect(Math.abs(px.normal.x)).toBeCloseTo(1, 3);
    const reflected = reflectPointAcrossPlane({ x: 5, y: 3, z: 2 }, px);
    expect(reflected.x).toBeCloseTo(-5, 2);

    const p3 = seedSymmetryPlane(cloud, undefined, {
      mode: 'three-points',
      points: [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 10, z: 0 },
        { x: 0, y: 0, z: 10 },
      ],
    });
    expect(Math.abs(p3.normal.x)).toBeCloseTo(1, 4);

    expect(() =>
      seedSymmetryPlane(cloud, undefined, {
        mode: 'three-points',
        points: [
          { x: 0, y: 0, z: 0 },
          { x: 1, y: 0, z: 0 },
          { x: 2, y: 0, z: 0 },
        ],
      }),
    ).toThrow(/collinear/i);

    const pLine = seedSymmetryPlane(cloud, undefined, {
      mode: 'line',
      points: [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 10 },
      ],
      viewNormal: { x: 0, y: 1, z: 0 },
    });
    expect(Math.abs(pLine.normal.x)).toBeCloseTo(1, 4);
  });

  it('optimizes a shifted symmetry plane back to center and builds mirrored overlay mesh', () => {
    const cloud = makeSymmetricCollarCloud();
    const base = seedSymmetryPlane(cloud, undefined, { mode: 'X' });
    const shifted = adjustSymmetryPlane(base, 2.5, 4, 0);
    const before = evaluateSymmetryPlane(cloud, undefined, shifted, {
      toleranceMm: 0.5,
      includeMirroredMesh: true,
    });
    expect(before.rmsErrorMm).toBeGreaterThan(0.5);
    expect(before.mirroredMesh).not.toBeNull();
    expect(before.mirroredMesh?.vertexColors?.length).toBe(before.mirroredMesh?.positions.length);

    const after = optimizeSymmetryPlane(cloud, undefined, shifted, {
      toleranceMm: 0.5,
      includeMirroredMesh: false,
    });
    expect(after.rmsErrorMm).toBeLessThan(before.rmsErrorMm * 0.5);
    expect(after.withinTolerancePct).toBeGreaterThan(80);
  });

  it('emits native Parts PlaneNode + scan-symmetry-plane history record without modifying scan', () => {
    const doc = createDocument();
    const cloud = makeSymmetricCollarCloud(1.2);
    const plane = seedSymmetryPlane(cloud, undefined, { mode: 'X' });
    const res = evaluateSymmetryPlane(cloud, undefined, plane, { toleranceMm: 0.5 });
    let seq = 1;
    const built = buildSymmetryDatumPlaneCommands(doc, 'scan-1', res, () => `n-${String(seq++)}`);
    expect(built.commands).toHaveLength(2);
    expect(built.planeId).toBe('n-1');
  });
});
