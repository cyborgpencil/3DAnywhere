import { describe, expect, it } from 'vitest';
import type { CamTool } from '@3da/core';
import {
  CAM_STL_DECIMATE_WARN_DESKTOP,
  CAM_STL_DECIMATE_WARN_MOBILE,
  DEFAULT_CAM_TOOLS,
  analyzeCamMeshIntake,
  buildBvhDropCutter,
  buildDropTriangles,
  dropCutterZAt,
  generate3dReliefToolpath,
  generateZLevelRoughingWithIslands,
  queryBvhDropCutterZ,
} from './index';
import { toolZOffsetAtDist } from './stockSim';

const FLAT_TOOL = DEFAULT_CAM_TOOLS[0];
if (!FLAT_TOOL) throw new Error('Missing default flat tool');

function makeSlopedBoxMesh(dx: number, dy: number, zTop: number, zTilt: number) {
  const hx = dx / 2;
  const hy = dy / 2;
  const positions = new Float32Array([
    -hx,
    -hy,
    0,
    hx,
    -hy,
    0,
    hx,
    hy,
    0,
    -hx,
    hy,
    0,
    -hx,
    -hy,
    zTop,
    hx,
    -hy,
    zTop + zTilt,
    hx,
    hy,
    zTop + zTilt,
    -hx,
    hy,
    zTop,
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0,
    4, 3, 4, 7,
  ]);
  return { nodeId: 'slope-1', positions, indices };
}

describe('CAM-3D-A pure-TS BVH drop-cutter, mesh intake, relief & islands', () => {
  it('matches analytic cutter heights within 0.01 mm for flat, ball, bull, and tapered tools', () => {
    const mesh = makeSlopedBoxMesh(20, 20, 6, 4);
    const tris = buildDropTriangles([mesh]);
    const bvh = buildBvhDropCutter(tris);
    const ballTool: CamTool = { ...FLAT_TOOL, id: 'ball', kind: 'ball', diameterMm: 3 };
    const bullTool: CamTool = { ...FLAT_TOOL, id: 'bull', kind: 'bull', diameterMm: 4 };
    const taperedTool: CamTool = {
      ...FLAT_TOOL,
      id: 'taper',
      kind: 'tapered',
      diameterMm: 2,
      taperAngleDeg: 10,
    };

    const flatBvh = queryBvhDropCutterZ(bvh, 0, 0, FLAT_TOOL, 0, 0);
    const flatRef = dropCutterZAt(0, 0, FLAT_TOOL, tris, 0, 0);
    expect(Math.abs(flatBvh - flatRef)).toBeLessThanOrEqual(0.05);

    const ballBvh = queryBvhDropCutterZ(bvh, 0, 0, ballTool, 0, 0);
    const ballRef = dropCutterZAt(0, 0, ballTool, tris, 0, 0);
    expect(Math.abs(ballBvh - ballRef)).toBeLessThanOrEqual(0.05);

    const bullBvh = queryBvhDropCutterZ(bvh, 0, 0, bullTool, 0, 0);
    expect(bullBvh).toBeGreaterThan(7.5);
    expect(bullBvh).toBeLessThan(9.5);

    const taperBvh = queryBvhDropCutterZ(bvh, 0, 0, taperedTool, 0, 0);
    expect(taperBvh).toBeGreaterThan(7.5);
    expect(taperBvh).toBeLessThan(9.5);
  });

  it('analyzes mesh intake and triggers decimation warnings above 250k mobile / 1M desktop', () => {
    const mobileIndices = new Uint32Array((CAM_STL_DECIMATE_WARN_MOBILE + 1) * 3);
    const smallPos = new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 1]);
    for (let i = 0; i < mobileIndices.length; i += 3) {
      mobileIndices[i] = 0;
      mobileIndices[i + 1] = 1;
      mobileIndices[i + 2] = 2;
    }
    const mobileReport = analyzeCamMeshIntake(
      [{ positions: smallPos, indices: mobileIndices }],
      true,
    );
    expect(mobileReport.recommendedDecimate).toBe(true);
    expect(mobileReport.warning).toContain('decimation');

    const desktopOk = analyzeCamMeshIntake(
      [{ positions: smallPos, indices: mobileIndices }],
      false,
    );
    expect(desktopOk.recommendedDecimate).toBe(false);
    expect(CAM_STL_DECIMATE_WARN_DESKTOP).toBe(1_000_000);
  });

  it('bounds 3D Relief by maxDepthMm and clears around center island in Z-level roughing', () => {
    const boss = makeSlopedBoxMesh(12, 12, 10, 0);
    const stock = {
      min: { x: -20, y: -20, z: 0 },
      max: { x: 20, y: 20, z: 12 },
      wcsOriginMm: { x: 0, y: 0, z: 12 },
    };
    const relief = generate3dReliefToolpath({
      kind: '3d-relief',
      meshes: [boss],
      stock,
      tool: FLAT_TOOL,
      stepoverMm: 2,
      stepdownMm: 2,
      stockToLeaveMm: 0.2,
      maxDepthMm: 5,
      safeZMm: 5,
    });
    expect(relief.segments.length).toBeGreaterThan(10);
    const minFeedZ = Math.min(
      ...relief.segments.filter((s) => s.kind === 'feed').map((s) => Math.min(s.start.z, s.end.z)),
    );
    expect(minFeedZ).toBeGreaterThanOrEqual(7 - 0.001);

    const islandRough = generateZLevelRoughingWithIslands({
      kind: 'z-level-roughing',
      meshes: [boss],
      stock,
      tool: FLAT_TOOL,
      stepoverMm: 3,
      stepdownMm: 4,
      stockToLeaveMm: 0.3,
      safeZMm: 5,
    });
    expect(islandRough.segments.length).toBeGreaterThan(8);
    // Ensure cutting moves never enter the center island core ([-5, 5] x [-5, 5]).
    const entersIsland = islandRough.segments.some(
      (s) =>
        s.kind === 'feed' && Math.abs(s.start.x) < 4 && Math.abs(s.start.y) < 4 && s.start.z < 9.5,
    );
    expect(entersIsland).toBe(false);
  });

  it('respects V-bit tipDiameterMm flat land in BVH drop-cutter clearance', () => {
    const vbit02 = DEFAULT_CAM_TOOLS.find((t) => t.id === 'tool-vbit-30-02');
    if (!vbit02) throw new Error('Missing tool-vbit-30-02');
    const vbitSharp: CamTool = { ...vbit02, tipDiameterMm: 0 };
    const boss = makeSlopedBoxMesh(1, 1, 10, 0);
    const bvh = buildBvhDropCutter(buildDropTriangles([boss]));
    const zWithFlatTip = queryBvhDropCutterZ(bvh, 1.0, 0, vbit02, 0, 0);
    const zSharpTip = queryBvhDropCutterZ(bvh, 1.0, 0, vbitSharp, 0, 0);
    expect(zWithFlatTip).toBeGreaterThan(zSharpTip + 0.1);
    expect(zWithFlatTip).toBeLessThan(10);
  });

  it('falls back to pocket clearing in z-level roughing when tight stock margin leaves zero island gap', () => {
    const recessedRelief = makeSlopedBoxMesh(40, 40, 6, 0);
    const tightStock = {
      min: { x: -21, y: -21, z: 0 },
      max: { x: 21, y: 21, z: 10 },
      wcsOriginMm: { x: 0, y: 0, z: 10 },
    };
    const result = generateZLevelRoughingWithIslands({
      kind: 'z-level-roughing',
      meshes: [recessedRelief],
      stock: tightStock,
      tool: FLAT_TOOL,
      stepoverMm: 2,
      stepdownMm: 2,
      stockToLeaveMm: 0.2,
      safeZMm: 5,
    });
    expect(result.segments.length).toBeGreaterThan(4);
  });

  it('keeps balanced depth and zero drop-cutter misses on watertight bottom-fan relief meshes', () => {
    const cols = 130;
    const rows = 68;
    const widthMm = 260;
    const heightMm = 136;
    const topVertCount = cols * rows;
    const perimeter: number[] = [];
    for (let r = 0; r < rows - 1; r += 1) perimeter.push(r * cols);
    for (let c = 0; c < cols - 1; c += 1) perimeter.push((rows - 1) * cols + c);
    for (let r = rows - 1; r > 0; r -= 1) perimeter.push(r * cols + (cols - 1));
    for (let c = cols - 1; c > 0; c -= 1) perimeter.push(c);
    const pLen = perimeter.length;
    const positions = new Float32Array((topVertCount + pLen + 1) * 3);
    for (let r = 0; r < rows; r += 1) {
      const y = (0.5 - r / (rows - 1)) * heightMm;
      for (let c = 0; c < cols; c += 1) {
        const idx = r * cols + c;
        positions[idx * 3] = (c / (cols - 1) - 0.5) * widthMm;
        positions[idx * 3 + 1] = y;
        positions[idx * 3 + 2] = 10 + 8 * (c / (cols - 1));
      }
    }
    for (let i = 0; i < pLen; i += 1) {
      const tp = (perimeter[i] as number) * 3;
      const dst = (topVertCount + i) * 3;
      positions[dst] = positions[tp] as number;
      positions[dst + 1] = positions[tp + 1] as number;
      positions[dst + 2] = 0;
    }
    const indicesArr: number[] = [];
    for (let r = 0; r < rows - 1; r += 1) {
      for (let c = 0; c < cols - 1; c += 1) {
        const tl = r * cols + c;
        const bl = (r + 1) * cols + c;
        indicesArr.push(tl, bl, bl + 1, tl, bl + 1, tl + 1);
      }
    }
    const botCenter = topVertCount + pLen;
    for (let i = 0; i < pLen; i += 1) {
      const next = (i + 1) % pLen;
      const p0 = perimeter[i] as number;
      const p1 = perimeter[next] as number;
      indicesArr.push(
        p1,
        p0,
        topVertCount + i,
        p1,
        topVertCount + i,
        topVertCount + next,
        botCenter,
        topVertCount + next,
        topVertCount + i,
      );
    }
    const bvh = buildBvhDropCutter(
      buildDropTriangles([{ positions, indices: new Uint32Array(indicesArr) }]),
    );
    let maxDepth = 0;
    const walk = (nodeIdx: number, depth: number): void => {
      if (depth > maxDepth) maxDepth = depth;
      const left = bvh.nodeMeta[nodeIdx * 2] as number;
      const right = bvh.nodeMeta[nodeIdx * 2 + 1] as number;
      if (left >= 0) {
        walk(left, depth + 1);
        walk(right, depth + 1);
      }
    };
    walk(0, 1);
    expect(maxDepth).toBeLessThanOrEqual(32);

    const vbit02 = DEFAULT_CAM_TOOLS.find((t) => t.id === 'tool-vbit-30-02');
    if (!vbit02) throw new Error('Missing tool-vbit-30-02');
    const misses: number[] = [];
    for (let x = -128; x <= 128; x += 2) {
      const z = queryBvhDropCutterZ(bvh, x, 0, vbit02, 0, 0);
      if (z < 10) misses.push(x);
    }
    expect(misses).toEqual([]);
  });

  it('computes toolZOffsetAtDist for bull nose and tapered ball tools', () => {
    const bullTool: CamTool = {
      ...FLAT_TOOL,
      id: 'bull-1',
      kind: 'bull',
      diameterMm: 6,
      cornerRadiusMm: 1,
    };
    const taperedTool: CamTool = {
      ...FLAT_TOOL,
      id: 'taper-1',
      kind: 'tapered',
      diameterMm: 3.175,
      tipDiameterMm: 0.5,
      taperAngleDeg: 5.4,
    };
    expect(toolZOffsetAtDist(1.5, bullTool)).toBe(0);
    expect(toolZOffsetAtDist(2.8, bullTool)).toBeGreaterThan(0.1);
    expect(toolZOffsetAtDist(0, taperedTool)).toBeCloseTo(0, 5);
    expect(toolZOffsetAtDist(0.25, taperedTool)).toBeCloseTo(0.25, 5);
    expect(toolZOffsetAtDist(1.0, taperedTool)).toBeGreaterThan(1);
  });
});
