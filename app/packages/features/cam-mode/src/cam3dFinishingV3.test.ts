import { describe, expect, it } from 'vitest';
import type { CamStockBox, CamTool } from '@3da/core';
import { buildDropTriangles } from './dropCutter';
import {
  classifyTriangleSlopeDeg,
  computeScallopStepoverMm,
  generatePencilFinishing,
  generateScallopFinishing,
  generateSteepShallowFinishing,
  generateTrueWaterlineFinishing,
  sliceMeshAtZLoops,
} from './cam3dFinishingV3';

const BOX_TOOL: CamTool = {
  id: 't-ball',
  name: '3mm Ball',
  kind: 'ball',
  toolNumber: 1,
  diameterMm: 3,
  fluteLengthMm: 12,
  flutes: 2,
  spindleRpm: 12000,
  feedMmMin: 600,
  plungeMmMin: 200,
};

const STOCK: CamStockBox = {
  min: { x: -12, y: -12, z: 0 },
  max: { x: 12, y: 12, z: 10 },
  wcsOriginMm: { x: 0, y: 0, z: 10 },
};

function makeClosedBoxMesh(half = 8, zTop = 8) {
  const positions = new Float32Array([
    -half,
    -half,
    0,
    half,
    -half,
    0,
    half,
    half,
    0,
    -half,
    half,
    0,
    -half,
    -half,
    zTop,
    half,
    -half,
    zTop,
    half,
    half,
    zTop,
    -half,
    half,
    zTop,
  ]);
  const indices = new Uint32Array([
    0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7, 4, 5, 6, 4, 6, 7,
  ]);
  return [{ positions, indices }];
}

function makeValleyMesh() {
  // V-shaped trough centered along x=0 (`z = 2 + 0.5 * |x|`) inside [-10,10]^2
  const positions = new Float32Array([
    -10, -10, 7, 0, -10, 2, 10, -10, 7, -10, 10, 7, 0, 10, 2, 10, 10, 7,
  ]);
  const indices = new Uint32Array([0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4]);
  return [{ positions, indices }];
}

describe('CAM-3D-B finishing engines', () => {
  it('stitches closed slice loops and offsets true Waterline contours outward', () => {
    const meshes = makeClosedBoxMesh(8, 8);
    const tris = buildDropTriangles(meshes);
    const loops = sliceMeshAtZLoops(tris, 4);
    expect(loops.length).toBeGreaterThanOrEqual(1);
    const loop = loops[0] ?? [];
    expect(loop.length).toBeGreaterThanOrEqual(4);

    const res = generateTrueWaterlineFinishing({
      kind: 'waterline-finishing',
      meshes,
      stock: STOCK,
      tool: BOX_TOOL,
      stepoverMm: 1.5,
      stepdownMm: 2,
      stockToLeaveMm: 0.2,
      angleDeg: 0,
      safeZMm: 5,
    });
    expect(res.segments.length).toBeGreaterThan(4);
    const feedMaxX = Math.max(...res.segments.filter((s) => s.kind === 'feed').map((s) => s.end.x));
    expect(feedMaxX).toBeGreaterThan(9.4);
  });

  it('computes constant scallop stepover formula and generates inward loops', () => {
    const step = computeScallopStepoverMm(1.5, 0.015);
    expect(step).toBeGreaterThan(0.2);
    expect(step).toBeLessThan(1.35);

    const meshes = makeClosedBoxMesh(8, 8);
    const res = generateScallopFinishing({
      kind: 'scallop-finishing',
      meshes,
      stock: STOCK,
      tool: BOX_TOOL,
      stepoverMm: 1,
      stepdownMm: 2,
      stockToLeaveMm: 0,
      angleDeg: 0,
      safeZMm: 5,
      scallopCuspMm: 0.015,
    });
    expect(res.segments.some((s) => s.kind === 'feed')).toBe(true);
    expect(res.passCount).toBeGreaterThanOrEqual(2);
  });

  it('detects concave valley crease paths for Pencil finishing', () => {
    const meshes = makeValleyMesh();
    const res = generatePencilFinishing({
      kind: 'pencil-finishing',
      meshes,
      stock: STOCK,
      tool: BOX_TOOL,
      stepoverMm: 1,
      stepdownMm: 1,
      stockToLeaveMm: 0,
      angleDeg: 0,
      safeZMm: 5,
    });
    const feedPts = res.segments.filter((s) => s.kind === 'feed');
    expect(feedPts.length).toBeGreaterThan(0);
    const minAbsX = Math.min(...feedPts.map((s) => Math.abs(s.end.x)));
    expect(minAbsX).toBeLessThan(2.5);
  });

  it('classifies triangle slope angles and splits Steep/Shallow finishing at threshold', () => {
    const tris = buildDropTriangles(makeClosedBoxMesh(8, 8));
    const wallSlope = tris[0] ? classifyTriangleSlopeDeg(tris[0]) : 0;
    const lastTri = tris[tris.length - 1];
    const roofSlope = lastTri ? classifyTriangleSlopeDeg(lastTri) : 90;
    expect(wallSlope).toBeGreaterThan(80);
    expect(roofSlope).toBeLessThan(10);

    const res = generateSteepShallowFinishing({
      kind: 'steep-shallow-finishing',
      meshes: makeClosedBoxMesh(8, 8),
      stock: STOCK,
      tool: BOX_TOOL,
      stepoverMm: 1.5,
      stepdownMm: 2,
      stockToLeaveMm: 0,
      angleDeg: 0,
      safeZMm: 5,
      steepShallowDeg: 45,
      scallopCuspMm: 0.02,
    });
    expect(res.segments.length).toBeGreaterThan(10);
    expect(res.passCount).toBeGreaterThanOrEqual(2);
  });
});
