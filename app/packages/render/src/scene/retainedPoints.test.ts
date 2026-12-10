import { Group, Points } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createRetainedPoints, type WorldScanCloud } from './retainedPoints';

function makeCloud(overrides: Partial<WorldScanCloud> = {}): WorldScanCloud {
  return {
    id: 'scan-1',
    revision: 1,
    positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
    colors: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255]),
    visible: true,
    cropBox: { minX: -1, minY: -1, minZ: -1, maxX: 11, maxY: 11, maxZ: 1 },
    reconstructedMesh: null,
    ...overrides,
  };
}

describe('createRetainedPoints', () => {
  it('retains scan point clouds across idle updates, rebuilds on revision change, and disposes cleanly', () => {
    const group = new Group();
    const layer = createRetainedPoints(group);

    expect(layer.update([makeCloud()])).toEqual({ created: 1, removed: 0, updated: 0 });
    expect(group.children).toHaveLength(1);
    const entryGroup = group.children[0] as Group;
    const pts = entryGroup.children.find((c): c is Points => c instanceof Points);
    expect(pts).toBeDefined();
    if (!pts) throw new Error('expected Points child');
    const disposeGeom = vi.spyOn(pts.geometry, 'dispose');

    expect(layer.update([makeCloud()])).toEqual({ created: 0, removed: 0, updated: 0 });
    expect(disposeGeom).not.toHaveBeenCalled();

    expect(
      layer.update([
        makeCloud({
          revision: 2,
          reconstructedMesh: {
            positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
            indices: new Uint32Array([0, 1, 2]),
          },
        }),
      ]),
    ).toEqual({ created: 0, removed: 0, updated: 1 });
    expect(disposeGeom).toHaveBeenCalledTimes(1);

    expect(layer.update([])).toEqual({ created: 0, removed: 1, updated: 0 });
    expect(group.children).toHaveLength(0);
    layer.dispose();
  });
});
