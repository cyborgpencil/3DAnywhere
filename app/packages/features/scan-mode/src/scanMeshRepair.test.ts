import { describe, expect, it } from 'vitest';
import {
  analyzeScanMesh,
  fillScanMeshHoles,
  fixScanMeshNormals,
  taubinSmoothMesh,
} from './scanMeshRepair';
import { buildPointCloudData } from './scanParsers';

function makeOpenTubeWithSmallHole(segments = 20, radius = 20, height = 40) {
  const posList: number[] = [];
  const idxList: number[] = [];
  // 4 rings (3 height bands) so an omitted middle-band quad forms an enclosed 4-edge hole
  // without merging into either open bore rim.
  for (let r = 0; r < 4; r += 1) {
    const z = (r / 3) * height;
    for (let i = 0; i < segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      posList.push(Math.cos(a) * radius, Math.sin(a) * radius, z);
    }
  }
  for (let r = 0; r < 3; r += 1) {
    for (let i = 0; i < segments; i += 1) {
      if (r === 1 && i === 0) continue;
      const a = r * segments + i;
      const b = r * segments + ((i + 1) % segments);
      const c = (r + 1) * segments + i;
      const d = (r + 1) * segments + ((i + 1) % segments);
      idxList.push(a, b, d, a, d, c);
    }
  }
  return buildPointCloudData(new Float32Array(posList), undefined, undefined, {
    positions: new Float32Array(posList),
    indices: new Uint32Array(idxList),
  });
}

describe('scanMeshRepair', () => {
  it('fills only small holes (leaving large open tube bores open) with consistent winding', () => {
    const tube = makeOpenTubeWithSmallHole(20, 20, 40);
    if (!tube.mesh) throw new Error('expected tube mesh');
    const before = analyzeScanMesh(tube.mesh.positions, tube.mesh.indices);
    expect(before.holes).toHaveLength(3);
    expect(before.holes[0]?.edgeCount).toBe(4);
    expect(before.holes[1]?.edgeCount).toBe(20);
    expect(before.holes[2]?.edgeCount).toBe(20);
    expect(before.isWatertight).toBe(false);

    const filled = fillScanMeshHoles(tube, { maxHoleEdges: 8 });
    expect(filled.filledHoleCount).toBe(1);
    expect(filled.addedTriangles).toBe(4);
    if (!filled.cloud.mesh) throw new Error('expected filled mesh');

    const after = analyzeScanMesh(filled.cloud.mesh.positions, filled.cloud.mesh.indices);
    expect(after.holes).toHaveLength(2); // Both open tube bore ends preserved!
    expect(after.flippedEdges).toBe(0); // Directed hole winding matches neighbors!
  });

  it('detects and fixes flipped triangle normals', () => {
    const tube = makeOpenTubeWithSmallHole(16, 15, 30);
    if (!tube.mesh) throw new Error('expected tube mesh');
    const flippedIdx = tube.mesh.indices.slice();
    // Invert triangle 0 winding
    const tmp = flippedIdx[1] ?? 0;
    flippedIdx[1] = flippedIdx[2] ?? 0;
    flippedIdx[2] = tmp;
    const broken = buildPointCloudData(tube.mesh.positions, undefined, undefined, {
      positions: tube.mesh.positions,
      indices: flippedIdx,
    });
    const diagBefore = analyzeScanMesh(tube.mesh.positions, flippedIdx);
    expect(diagBefore.flippedEdges).toBeGreaterThan(0);

    const fixed = fixScanMeshNormals(broken);
    expect(fixed.flippedCount).toBeGreaterThan(0);
    if (!fixed.cloud.mesh) throw new Error('expected fixed mesh');
    const diagAfter = analyzeScanMesh(fixed.cloud.mesh.positions, fixed.cloud.mesh.indices);
    expect(diagAfter.flippedEdges).toBe(0);
  });

  it('applies Taubin smooth while locking open boundary rim vertices exactly', () => {
    const tube = makeOpenTubeWithSmallHole(16, 20, 40);
    if (!tube.mesh) throw new Error('expected tube mesh');
    const bumpy = tube.mesh.positions.slice();
    // Push one interior vertex (ring 1, opposite side from hole) outward radially
    const midIdx = 16 + 8;
    const origX = bumpy[midIdx * 3] ?? 0;
    bumpy[midIdx * 3] = origX + 8;
    const cloud = buildPointCloudData(bumpy, undefined, undefined, {
      positions: bumpy,
      indices: tube.mesh.indices,
    });
    const origRimX = bumpy[0] ?? 0;
    const smoothed = taubinSmoothMesh(cloud, { iterations: 4 });
    if (!smoothed.mesh) throw new Error('expected smoothed mesh');
    expect(smoothed.mesh.positions[0]).toBeCloseTo(origRimX, 5); // Boundary rim locked!
    expect(Math.abs((smoothed.mesh.positions[midIdx * 3] ?? 0) - origX)).toBeLessThan(8);
  });
});
