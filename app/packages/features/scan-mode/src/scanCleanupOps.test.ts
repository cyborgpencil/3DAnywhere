import { describe, expect, it } from 'vitest';
import {
  clipMeshByPlane,
  deleteSelectedTriangles,
  detectFloatingFragments,
  removeFloatingFragments,
} from './scanCleanupOps';
import { buildPointCloudData } from './scanParsers';

function makeMainPlusDebrisCloud() {
  // Large 4-tri quad + 2 isolated 1-tri fragments
  const positions = new Float32Array([
    0, 0, 0, 10, 0, 0, 20, 0, 0, 0, 10, 0, 10, 10, 0, 20, 10, 0,
    // Fragment 1
    50, 0, 0, 52, 0, 0, 51, 2, 0,
    // Fragment 2
    -50, 0, 0, -48, 0, 0, -49, 2, 0,
  ]);
  const indices = new Uint32Array([0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 6, 7, 8, 9, 10, 11]);
  return buildPointCloudData(positions, undefined, undefined, { positions, indices });
}

describe('scanCleanupOps', () => {
  it('deletes selected triangles and compacts vertex buffers', () => {
    const cloud = makeMainPlusDebrisCloud();
    const res = deleteSelectedTriangles(cloud, [4, 5]);
    expect(res.removedTriangles).toBe(2);
    expect(res.cloud.mesh ? res.cloud.mesh.indices.length / 3 : 0).toBe(4);
    expect(res.cloud.mesh ? res.cloud.mesh.positions.length / 3 : 0).toBe(6);
  });

  it('clips mesh by plane splitting crossing triangles cleanly', () => {
    const positions = new Float32Array([0, 0, 0, 20, 0, 0, 20, 10, 0, 0, 10, 0]);
    const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
    const cloud = buildPointCloudData(positions, undefined, undefined, { positions, indices });

    const clipped = clipMeshByPlane(cloud, 'YZ', 10, 'positive');
    expect(clipped.cloud.mesh).toBeDefined();
    expect(clipped.cloud.boundsMm.minX).toBeCloseTo(10, 3);
    expect(clipped.cloud.boundsMm.maxX).toBeCloseTo(20, 3);
    expect(clipped.cloud.mesh ? clipped.cloud.mesh.indices.length / 3 : 0).toBeGreaterThanOrEqual(
      2,
    );
  });

  it('detects and removes floating debris fragments while keeping the main body', () => {
    const cloud = makeMainPlusDebrisCloud();
    if (!cloud.mesh) throw new Error('expected mesh');
    const det = detectFloatingFragments(cloud.mesh.positions, cloud.mesh.indices, 4);
    expect(det.fragmentCount).toBe(2);
    expect(det.markers).toHaveLength(2);
    expect(det.markers[0]?.label).toBe('F1');
    expect(det.markers[1]?.label).toBe('F2');

    const cleaned = removeFloatingFragments(cloud, 4);
    expect(cleaned.removedFragments).toBe(2);
    expect(cleaned.removedTriangles).toBe(2);
    expect(cleaned.cloud.mesh ? cleaned.cloud.mesh.indices.length / 3 : 0).toBe(4);
  });
});
