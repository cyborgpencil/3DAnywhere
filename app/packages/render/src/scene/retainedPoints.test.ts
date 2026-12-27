import { Group, Mesh, type MeshStandardMaterial, Points, type PointsMaterial } from 'three';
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

  it('applies colorHex, opacity, and transform updates cleanly in place', () => {
    const group = new Group();
    const layer = createRetainedPoints(group);
    const mesh = {
      positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
      indices: new Uint32Array([0, 1, 2]),
    };

    expect(
      layer.update([
        makeCloud({
          reconstructedMesh: mesh,
          colorHex: '#2ec4c6',
          opacity: 0.5,
          transform: {
            positionMm: { x: 10, y: -5, z: 2 },
            rotationDeg: { x: 0, y: 90, z: 0 },
            scale: { x: 1, y: 1, z: 1 },
          },
        }),
      ]),
    ).toEqual({ created: 1, removed: 0, updated: 0 });

    const entryGroup = group.children[0] as Group;
    expect(entryGroup.position.x).toBeCloseTo(10);
    expect(entryGroup.position.y).toBeCloseTo(-5);
    expect(entryGroup.position.z).toBeCloseTo(2);
    expect(entryGroup.rotation.y).toBeCloseTo(Math.PI / 2);

    const pts = entryGroup.children.find((c): c is Points => c instanceof Points);
    const ptsMat = pts?.material as PointsMaterial;
    expect(ptsMat.color.getHex()).toBe(0x2ec4c6);
    expect(ptsMat.transparent).toBe(true);
    expect(ptsMat.opacity).toBeCloseTo(0.5);
    expect(ptsMat.depthWrite).toBe(false);

    const meshObj = entryGroup.children.find((c): c is Mesh => c instanceof Mesh);
    const meshMat = meshObj?.material as MeshStandardMaterial;
    expect(meshMat.color.getHex()).toBe(0x2ec4c6);
    expect(meshMat.opacity).toBeCloseTo(0.5);

    expect(
      layer.update([
        makeCloud({
          reconstructedMesh: mesh,
          colorHex: '#ff9f1c',
          opacity: 1,
        }),
      ]),
    ).toEqual({ created: 0, removed: 0, updated: 1 });
    expect(entryGroup.position.x).toBeCloseTo(0);
    const pts2 = entryGroup.children.find((c): c is Points => c instanceof Points);
    const ptsMat2 = pts2?.material as PointsMaterial;
    expect(ptsMat2.color.getHex()).toBe(0xff9f1c);
    expect(ptsMat2.transparent).toBe(false);
    expect(ptsMat2.depthWrite).toBe(true);

    layer.dispose();
  });

  it('renders amber selection overlay and hides masked triangles cleanly', () => {
    const group = new Group();
    const layer = createRetainedPoints(group);
    const mesh = {
      positions: new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    };

    expect(
      layer.update([
        makeCloud({
          reconstructedMesh: mesh,
          selectedTriangleIndices: [0],
          hiddenTriangleIndices: [1],
        }),
      ]),
    ).toEqual({ created: 1, removed: 0, updated: 0 });

    const entryGroup = group.children[0] as Group;
    const meshes = entryGroup.children.filter((c): c is Mesh => c instanceof Mesh);
    expect(meshes).toHaveLength(2);
    const baseMesh = meshes.find((m) => m.name !== 'scan-selection-overlay');
    const selMesh = meshes.find((m) => m.name === 'scan-selection-overlay');
    expect(baseMesh?.geometry.getIndex()?.count).toBe(3); // 1 visible tri
    expect(selMesh?.geometry.getIndex()?.count).toBe(3); // 1 selected tri

    const disposeSel = selMesh ? vi.spyOn(selMesh.geometry, 'dispose') : null;
    expect(
      layer.update([
        makeCloud({
          reconstructedMesh: mesh,
          selectedTriangleIndices: [],
          hiddenTriangleIndices: [],
        }),
      ]),
    ).toEqual({ created: 0, removed: 0, updated: 1 });
    expect(disposeSel).toHaveBeenCalledTimes(1);
    layer.dispose();
  });
});
