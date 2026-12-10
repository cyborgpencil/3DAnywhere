import { Group, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { createRetainedCamHeightfieldLayer } from './camHeightfieldLayer';

const STOCK = {
  min: { x: -20, y: -15, z: 0 },
  max: { x: 20, y: 15, z: 10 },
  wcsOriginMm: { x: 0, y: 0, z: 10 },
};

describe('createRetainedCamHeightfieldLayer', () => {
  it('retains geometry and texture across scrub updates and paints dirty regions in place', () => {
    const parent = new Group();
    const layer = createRetainedCamHeightfieldLayer(parent);
    const nx = 16;
    const ny = 12;
    const heights = new Float32Array(nx * ny).fill(10);
    const gougeMask = new Uint8Array(nx * ny);

    const first = layer.update({ stock: STOCK, nx, ny, heights, gougeMask, dirtyRect: null });
    expect(first.rebuiltGeometry).toBe(true);
    expect(first.dirtyTexelsUpdated).toBe(nx * ny);

    const meshBefore = parent.getObjectByName('cam-sim-heightfield');
    expect(meshBefore).toBeInstanceOf(Mesh);
    const geomBefore = (meshBefore as Mesh).geometry;

    heights[5 * nx + 8] = 6;
    gougeMask[5 * nx + 8] = 1;
    const second = layer.update({
      stock: STOCK,
      nx,
      ny,
      heights,
      gougeMask,
      dirtyRect: { minX: 7, minY: 4, maxX: 9, maxY: 6 },
    });
    expect(second.rebuiltGeometry).toBe(false);
    expect(second.dirtyTexelsUpdated).toBe(9);
    const meshAfter = parent.getObjectByName('cam-sim-heightfield') as Mesh;
    expect(meshAfter).toBe(meshBefore);
    expect(meshAfter.geometry).toBe(geomBefore);
    const pos = meshAfter.geometry.getAttribute('position');
    expect(pos.getZ(5 * nx + 8)).toBe(6);

    const cleared = layer.update(null);
    expect(cleared.dirtyTexelsUpdated).toBe(0);
    expect(parent.getObjectByName('cam-sim-heightfield')).toBeUndefined();
    layer.dispose();
  });
});
