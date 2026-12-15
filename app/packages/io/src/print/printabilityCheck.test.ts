import { describe, expect, it } from 'vitest';
import { analyzeMeshesPrintability, type PrintabilityMeshInput } from './printabilityCheck';

function makeBox(
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): PrintabilityMeshInput {
  const pos = new Float32Array([
    minX,
    minY,
    minZ,
    maxX,
    minY,
    minZ,
    maxX,
    maxY,
    minZ,
    minX,
    maxY,
    minZ,
    minX,
    minY,
    maxZ,
    maxX,
    minY,
    maxZ,
    maxX,
    maxY,
    maxZ,
    minX,
    maxY,
    maxZ,
  ]);
  // Outward-facing CCW triangles for each of the 6 faces
  const idx = new Uint32Array([
    0,
    2,
    1,
    0,
    3,
    2, // -Z bottom
    4,
    5,
    6,
    4,
    6,
    7, // +Z top
    0,
    1,
    5,
    0,
    5,
    4, // -Y front
    2,
    3,
    7,
    2,
    7,
    6, // +Y back
    0,
    4,
    7,
    0,
    7,
    3, // -X left
    1,
    2,
    6,
    1,
    6,
    5, // +X right
  ]);
  return { positionsMm: pos, indices: idx, triangleCount: 12 };
}

function makeSlopedPrism(slopeDegFromVertical: number, height = 20): PrintabilityMeshInput {
  const dx = Math.tan((slopeDegFromVertical * Math.PI) / 180) * height;
  const pos = new Float32Array([
    0,
    0,
    0,
    20,
    0,
    0,
    20,
    20,
    0,
    0,
    20,
    0,
    -dx,
    0,
    height,
    20 + dx,
    0,
    height,
    20 + dx,
    20,
    height,
    -dx,
    20,
    height,
  ]);
  const idx = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2,
    6, 1, 6, 5,
  ]);
  return { positionsMm: pos, indices: idx, triangleCount: 12 };
}

describe('analyzeMeshesPrintability', () => {
  it('returns ready status with zero warnings on empty input and grounded cubes', () => {
    const empty = analyzeMeshesPrintability([]);
    expect(empty.summary.status).toBe('ready');
    expect(empty.summary.bodyCount).toBe(0);
    expect(empty.overhangPositions.length).toBe(0);

    const cube = makeBox(0, 0, 0, 20, 20, 20);
    const res = analyzeMeshesPrintability([cube]);
    expect(res.summary.status).toBe('ready');
    expect(res.summary.overhangTriangleCount).toBe(0);
    expect(res.summary.thinWallTriangleCount).toBe(0);
    expect(res.summary.bedContactAreaMm2).toBeCloseTo(400, 3);
    expect(res.bedContactPositions.length).toBe(18);
  });

  it('flags elevated >45 deg overhangs while still reporting grounded bed contact', () => {
    const base = makeBox(0, 0, 0, 20, 20, 10);
    const overhangRoof = makeBox(-15, -10, 10, 35, 30, 18); // 50x40 bottom at Z=10
    const res = analyzeMeshesPrintability([base, overhangRoof], {}, 3);
    expect(res.revision).toBe(3);
    expect(res.summary.status).toBe('warn');
    expect(res.summary.overhangTriangleCount).toBe(2);
    expect(res.summary.overhangAreaMm2).toBeCloseTo(2000, 3);
    expect(res.summary.bedContactAreaMm2).toBeCloseTo(400, 3);
    expect(res.overhangPositions.length).toBe(18);
  });

  it('does not flag shallow 30 deg chamfered slopes above the overhang cutoff', () => {
    const safeChamfer = makeSlopedPrism(30, 20);
    const res = analyzeMeshesPrintability([safeChamfer]);
    expect(res.summary.overhangTriangleCount).toBe(0);
    expect(res.summary.bedContactAreaMm2).toBeCloseTo(400, 3);
    expect(res.summary.status).toBe('ready');
  });

  it('flags walls thinner than 1.2 mm and records minimum wall thickness', () => {
    const thinPlate = makeBox(0, 0, 0, 0.8, 30, 15);
    const res = analyzeMeshesPrintability([thinPlate]);
    expect(res.summary.status).toBe('warn');
    expect(res.summary.thinWallTriangleCount).toBeGreaterThanOrEqual(4);
    expect(res.summary.minWallMm).not.toBeNull();
    expect(res.summary.minWallMm ?? 99).toBeCloseTo(0.8, 2);
    expect(res.thinWallPositions.length).toBeGreaterThanOrEqual(36);
  });
});
