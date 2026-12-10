import { afterEach, describe, expect, it, vi } from 'vitest';
import { Scene, type Group, type Object3D } from 'three';
import { resetFeatureFlags, setFeatureFlagOverride, type CameraState } from '@3da/core';
import { createDisplayScene, createIdentityMat4, writeTranslationMat4 } from './displayScene';
import { createRetainedSolids } from './retainedSolids';
import {
  createRetainedWorldScene,
  DEFAULT_WORLD_LAYER_BUILDERS,
  type WorldLayerBuilders,
} from './retainedWorldScene';
import type { WorldSceneInput } from './worldSceneDiff';
import type { WorldSolidMesh } from './worldSolids';

const v = (x: number, y: number, z: number) => ({ x, y, z });
const camera: CameraState = {
  position: v(100, -100, 100),
  target: v(0, 0, 0),
  up: v(0, 0, 1),
  projection: 'perspective',
  zoom: 1,
};
const input: WorldSceneInput = {
  camera,
  viewport: { width: 800, height: 600 },
  frame: { origin: v(0, 0, 0), normal: v(0, 0, 1), xAxis: v(1, 0, 0), yAxis: v(0, 1, 0) },
  gridSizeMm: 5,
  lines: [{ start: v(0, 0, 0), end: v(10, 0, 0) }],
  polylines: [],
  points: [{ position: v(1, 2, 0), selected: true }],
};

function countingBuilders(): { builders: WorldLayerBuilders; calls: Record<string, number> } {
  const calls: Record<string, number> = {
    grid: 0,
    images: 0,
    points: 0,
    sketch: 0,
    solids: 0,
    marks: 0,
    overlay: 0,
  };
  const make =
    (name: string) =>
    (group: Object3D): void => {
      calls[name] = (calls[name] ?? 0) + 1;
      group.add(new Scene());
    };
  return {
    builders: {
      grid: make('grid'),
      images: (group) => ({
        update: () => {
          calls.images = (calls.images ?? 0) + 1;
          if (group.children.length === 0) group.add(new Scene());
        },
        dispose: () => undefined,
      }),
      points: (group) => ({
        update: () => {
          calls.points = (calls.points ?? 0) + 1;
          if (group.children.length === 0) group.add(new Scene());
        },
        dispose: () => undefined,
      }),
      sketch: make('sketch'),
      solids: (group) => ({
        update: () => {
          calls.solids = (calls.solids ?? 0) + 1;
          if (group.children.length === 0) group.add(new Scene());
        },
        dispose: () => undefined,
      }),
      overlay: make('overlay'),
      marks: make('marks'),
    },
    calls,
  };
}

describe('createRetainedWorldScene', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('keeps one group per layer in draw order', () => {
    const scene = new Scene();
    createRetainedWorldScene(scene, countingBuilders().builders);
    expect(scene.children.map((c) => c.name)).toEqual([
      'world-grid',
      'world-images',
      'world-points',
      'world-sketch',
      'world-solids',
      'world-marks',
      'world-overlay',
    ]);
  });

  it('builds once, then rebuilds only changed layers and keeps the rest', () => {
    const scene = new Scene();
    const { builders, calls } = countingBuilders();
    const world = createRetainedWorldScene(scene, builders);
    world.update(input);
    const sketchChild = scene.getObjectByName('world-sketch')?.children[0];
    const gridChild = scene.getObjectByName('world-grid')?.children[0];
    expect(world.update({ ...input, camera: { ...camera, zoom: 2 } }).redraw).toBe(true);
    expect(world.update({ ...input, camera: { ...camera, zoom: 2 } }).redraw).toBe(false);
    world.update({ ...input, camera: { ...camera, zoom: 2 }, gridSizeMm: 10 });
    expect(calls).toEqual({
      grid: 2,
      images: 1,
      points: 1,
      sketch: 1,
      solids: 1,
      marks: 1,
      overlay: 1,
    });
    expect(scene.getObjectByName('world-sketch')?.children[0]).toBe(sketchChild);
    expect(scene.getObjectByName('world-grid')?.children[0]).not.toBe(gridChild);
    expect(scene.getObjectByName('world-grid')?.children).toHaveLength(1);
  });

  it('disposes the geometry of a rebuilt layer, and everything on dispose', () => {
    const scene = new Scene();
    const world = createRetainedWorldScene(scene, {
      ...DEFAULT_WORLD_LAYER_BUILDERS,
      grid: () => undefined,
      solids: (group) => {
        const solids = createRetainedSolids(group, vi.fn());
        return {
          update: (inData) => {
            solids.update({
              solids: inData.solids ?? [],
              selected: inData.selectedSolids ?? [],
              hovered: inData.hoveredSolids ?? [],
              xray: Boolean(inData.xray),
            });
          },
          applyDisplayScene: solids.applyDisplayScene,
          dispose: solids.dispose,
        };
      },
    });
    world.update(input);
    const sketch = scene.getObjectByName('world-sketch');
    const first = sketch?.children[0] as unknown as { geometry: { dispose: () => void } };
    const spy = vi.spyOn(first.geometry, 'dispose');
    world.update({ ...input, lines: [{ start: v(0, 0, 0), end: v(20, 0, 0) }] });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(sketch?.children).toHaveLength(2);
    world.dispose();
    expect(scene.children).toHaveLength(0);
  });

  it('draws the real sketch layer: a line and a selected point', () => {
    const scene = new Scene();
    const world = createRetainedWorldScene(scene, {
      ...DEFAULT_WORLD_LAYER_BUILDERS,
      grid: () => undefined,
      solids: (group) => {
        const solids = createRetainedSolids(group, vi.fn());
        return {
          update: (inData) => {
            solids.update({
              solids: inData.solids ?? [],
              selected: inData.selectedSolids ?? [],
              hovered: inData.hoveredSolids ?? [],
              xray: Boolean(inData.xray),
            });
          },
          applyDisplayScene: solids.applyDisplayScene,
          dispose: solids.dispose,
        };
      },
    });
    world.update(input);
    const kinds = scene.getObjectByName('world-sketch')?.children.map((c) => c.type);
    expect(kinds).toEqual(['Line', 'Mesh']);
  });

  it('syncs and applies DisplayScene transforms in place without rebuilding solids', () => {
    setFeatureFlagOverride('displaySceneCursor', true);
    const scene = new Scene();
    const world = createRetainedWorldScene(scene, {
      ...DEFAULT_WORLD_LAYER_BUILDERS,
      grid: () => undefined,
      solids: (group) => {
        const solids = createRetainedSolids(group, vi.fn());
        return {
          update: (inData) => {
            solids.update({
              solids: inData.solids ?? [],
              selected: inData.selectedSolids ?? [],
              hovered: inData.hoveredSolids ?? [],
              xray: Boolean(inData.xray),
            });
          },
          applyDisplayScene: solids.applyDisplayScene,
          dispose: solids.dispose,
        };
      },
    });
    const solid: WorldSolidMesh = {
      handleId: 'h1',
      featureId: 'f1',
      mesh: {
        meshVersion: 'v1',
        positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
        indices: new Uint32Array([0, 1, 2]),
        triangleCount: 1,
      },
    };
    const ds = createDisplayScene();
    const first = world.update({ ...input, solids: [solid], displayScene: ds });
    expect(first.rebuild).toContain('solids');
    expect(ds.isDirty()).toBe(false);

    const solidsGroup = scene.getObjectByName('world-solids') as Group;
    const root = solidsGroup.children[1] as Group;

    ds.setBodyTransform('h1', writeTranslationMat4(createIdentityMat4(), 15, 20, -5));
    const second = world.update({ ...input, solids: [solid], displayScene: ds });
    expect(second.rebuild).toEqual([]);
    expect(second.redraw).toBe(true);
    expect(second.displaySceneDirty).toBe(true);
    expect(ds.isDirty()).toBe(false);
    expect(solidsGroup.children[1]).toBe(root);
    expect(root.matrix.elements[12]).toBe(15);
    expect(root.matrix.elements[13]).toBe(20);
    expect(root.matrix.elements[14]).toBe(-5);

    world.dispose();
  });
});
