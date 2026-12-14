import { Group, Mesh, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { createRetainedCamHeightfieldLayer } from './camHeightfieldLayer';
import { createRetainedWorldScene } from './retainedWorldScene';
import type { WorldSceneInput } from './worldSceneDiff';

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

  it('retains the heightfield layer inside createRetainedWorldScene across overlay updates', () => {
    const scene = new Scene();
    const retained = createRetainedWorldScene(scene);
    const nx = 16;
    const ny = 12;
    const heights = new Float32Array(nx * ny).fill(10);
    const base: WorldSceneInput = {
      camera: {
        position: { x: 0, y: 0, z: 100 },
        target: { x: 0, y: 0, z: 0 },
        up: { x: 0, y: 1, z: 0 },
        projection: 'orthographic',
        zoom: 1,
      },
      viewport: { width: 800, height: 600 },
      frame: {
        origin: { x: 0, y: 0, z: 0 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        yAxis: { x: 0, y: 1, z: 0 },
      },
      gridSizeMm: 10,
      lines: [],
      polylines: [],
      points: [],
      camOverlay: { stock: STOCK, heightfield: { stock: STOCK, nx, ny, heights } },
    };
    retained.update(base);
    const hfFirst = scene.getObjectByName('cam-sim-heightfield') as Mesh;
    expect(hfFirst).toBeInstanceOf(Mesh);
    const nextHeights = new Float32Array(heights);
    nextHeights[20] = 5;
    retained.update({
      ...base,
      camOverlay: {
        stock: STOCK,
        heightfield: {
          stock: STOCK,
          nx,
          ny,
          heights: nextHeights,
          dirtyRect: { minX: 3, minY: 1, maxX: 5, maxY: 2 },
        },
      },
    });
    expect(scene.getObjectByName('cam-sim-heightfield')).toBe(hfFirst);
    retained.dispose();
    expect(scene.getObjectByName('cam-sim-heightfield')).toBeUndefined();
  });
});
