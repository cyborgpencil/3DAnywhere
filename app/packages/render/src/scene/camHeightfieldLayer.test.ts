import { Group, Mesh, Scene, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { createRetainedCamHeightfieldLayer } from './camHeightfieldLayer';
import { createRetainedSolids } from './retainedSolids';
import {
  createRetainedWorldScene,
  DEFAULT_WORLD_LAYER_BUILDERS,
  type WorldLayerBuilders,
} from './retainedWorldScene';
import type { WorldSceneInput } from './worldSceneDiff';

const STOCK = {
  min: { x: -20, y: -15, z: 0 },
  max: { x: 20, y: 15, z: 10 },
  wcsOriginMm: { x: 0, y: 0, z: 10 },
};

const NODE_WORLD_BUILDERS: WorldLayerBuilders = {
  ...DEFAULT_WORLD_LAYER_BUILDERS,
  solids: (group: Object3D) => {
    const solids = createRetainedSolids(group, () => {});
    return {
      update: (input: WorldSceneInput) => {
        solids.update({
          solids: input.solids ?? [],
          selected: input.selectedSolids ?? [],
          hovered: input.hoveredSolids ?? [],
          xray: Boolean(input.xray),
        });
      },
      applyDisplayScene: solids.applyDisplayScene,
      getOutlineMeshes: solids.getOutlineMeshes,
      dispose: solids.dispose,
    };
  },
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
    const retained = createRetainedWorldScene(scene, NODE_WORLD_BUILDERS);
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

  it('paints opaque warm wood-toned texels with gouge red tint and rebuilds when switching tone', () => {
    const parent = new Group();
    const layer = createRetainedCamHeightfieldLayer(parent);
    const nx = 8;
    const ny = 8;
    const heights = new Float32Array(nx * ny).fill(10);
    heights[2 * nx + 3] = 4; // carved wood
    heights[4 * nx + 5] = 2; // gouged cell
    const gougeMask = new Uint8Array(nx * ny);
    gougeMask[4 * nx + 5] = 1;

    layer.update({ stock: STOCK, nx, ny, heights, gougeMask, materialTone: 'metal' });
    const metalMesh = parent.getObjectByName('cam-sim-heightfield') as Mesh;
    const switched = layer.update({
      stock: STOCK,
      nx,
      ny,
      heights,
      gougeMask,
      materialTone: 'wood',
    });
    expect(switched.rebuiltGeometry).toBe(true);
    const woodMesh = parent.getObjectByName('cam-sim-heightfield') as Mesh;
    expect(woodMesh).not.toBe(metalMesh);
    const mat = woodMesh.material as unknown as {
      transparent: boolean;
      opacity: number;
      map: { image: { data: Uint8Array } };
    };
    expect(mat.transparent).toBe(false);
    expect(mat.opacity).toBe(1);
    const tex = mat.map.image.data;
    const carvedIdx = (2 * nx + 3) * 4;
    expect(tex[carvedIdx] ?? 0).toBeGreaterThan(tex[carvedIdx + 1] ?? 0);
    expect(tex[carvedIdx + 1] ?? 0).toBeGreaterThan(tex[carvedIdx + 2] ?? 0);
    expect(tex[carvedIdx + 3]).toBe(255);
    const gougeIdx = (4 * nx + 5) * 4;
    expect(tex[gougeIdx]).toBe(229);
    expect(tex[gougeIdx + 1]).toBe(83);
    expect(tex[gougeIdx + 2]).toBe(75);
    expect(tex[gougeIdx + 3]).toBe(255);

    // Continuity check across the 0.02 mm carved threshold (no splotchy jump at z = 9.97 vs 10.0).
    const testCell = 3 * nx + 4;
    const hJustCarved = new Float32Array(heights);
    hJustCarved[testCell] = 9.97;
    layer.update({ stock: STOCK, nx, ny, heights: hJustCarved, gougeMask, materialTone: 'wood' });
    const cCarved = [
      tex[testCell * 4] ?? 0,
      tex[testCell * 4 + 1] ?? 0,
      tex[testCell * 4 + 2] ?? 0,
    ];
    const hTop = new Float32Array(heights);
    hTop[testCell] = 10.0;
    layer.update({ stock: STOCK, nx, ny, heights: hTop, gougeMask, materialTone: 'wood' });
    const cTop = [tex[testCell * 4] ?? 0, tex[testCell * 4 + 1] ?? 0, tex[testCell * 4 + 2] ?? 0];
    expect(Math.abs((cTop[0] ?? 0) - (cCarved[0] ?? 0))).toBeLessThanOrEqual(2);
    expect(Math.abs((cTop[1] ?? 0) - (cCarved[1] ?? 0))).toBeLessThanOrEqual(2);
    expect(Math.abs((cTop[2] ?? 0) - (cCarved[2] ?? 0))).toBeLessThanOrEqual(2);
    layer.dispose();
  });

  it('keeps lights visible while hiding uncarved solids, outlines, and overlays during heightfield/cleanStockView', () => {
    const scene = new Scene();
    const retained = createRetainedWorldScene(scene, NODE_WORLD_BUILDERS);
    const solidsGroup = scene.getObjectByName('world-solids') as Group;
    const solid = {
      handleId: 'body-1',
      featureId: 'feat-1',
      mesh: {
        positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
        indices: new Uint32Array([0, 1, 2]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
        triangleCount: 1,
      },
    };
    const nx = 8;
    const ny = 8;
    const heights = new Float32Array(nx * ny).fill(8);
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
      solids: [solid],
      selectedSolids: [{ kind: 'body', handleId: 'body-1' }],
      camOverlay: {
        stock: STOCK,
        segments: [{ start: { x: -5, y: 0, z: 8 }, end: { x: 5, y: 0, z: 8 }, kind: 'feed' }],
        heightfield: { stock: STOCK, nx, ny, heights, materialTone: 'wood' },
        cleanStockView: true,
      },
    };
    retained.update(base);
    const bodyChildren = solidsGroup.children.filter((c) => c.name !== 'world-solids-rig');
    expect(bodyChildren.length).toBeGreaterThan(0);
    expect(scene.getObjectByName('cam-sim-heightfield')).toBeInstanceOf(Mesh);
    expect(scene.getObjectByName('cam-toolpath-feed')).toBeUndefined();
    expect(solidsGroup.visible).toBe(true);
    expect(scene.getObjectByName('world-solids-rig')?.visible).toBe(true);
    for (const c of bodyChildren) expect(c.visible).toBe(false);
    expect(retained.getSelectionOutlineData().targets).toEqual([]);
    for (const name of ['world-grid', 'world-sketch', 'world-marks']) {
      expect(scene.getObjectByName(name)?.visible).toBe(false);
    }
    retained.update({
      ...base,
      camOverlay: { ...base.camOverlay, cleanStockView: false },
    });
    expect(scene.getObjectByName('cam-toolpath-feed')).toBeDefined();
    for (const c of bodyChildren) expect(c.visible).toBe(false);
    expect(retained.getSelectionOutlineData().targets).toEqual([]);
    for (const name of ['world-grid', 'world-sketch', 'world-marks']) {
      expect(scene.getObjectByName(name)?.visible).toBe(true);
    }
    retained.update({ ...base, camOverlay: { stock: STOCK } });
    for (const c of bodyChildren) expect(c.visible).toBe(true);
    expect(retained.getSelectionOutlineData().targets.length).toBe(1);
    retained.dispose();
  });
});
