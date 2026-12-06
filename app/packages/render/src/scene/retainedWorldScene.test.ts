import { describe, expect, it, vi } from 'vitest';
import { Scene, type Object3D } from 'three';
import type { CameraState } from '@3da/core';
import {
  createRetainedWorldScene,
  DEFAULT_WORLD_LAYER_BUILDERS,
  type WorldLayerBuilders,
} from './retainedWorldScene';
import type { WorldSceneInput } from './worldSceneDiff';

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
  it('keeps one group per layer in draw order', () => {
    const scene = new Scene();
    createRetainedWorldScene(scene, countingBuilders().builders);
    expect(scene.children.map((c) => c.name)).toEqual([
      'world-grid',
      'world-images',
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
    expect(calls).toEqual({ grid: 2, images: 1, sketch: 1, solids: 1, marks: 1, overlay: 1 });
    expect(scene.getObjectByName('world-sketch')?.children[0]).toBe(sketchChild);
    expect(scene.getObjectByName('world-grid')?.children[0]).not.toBe(gridChild);
    expect(scene.getObjectByName('world-grid')?.children).toHaveLength(1);
  });

  it('disposes the geometry of a rebuilt layer, and everything on dispose', () => {
    const scene = new Scene();
    const world = createRetainedWorldScene(scene, {
      ...DEFAULT_WORLD_LAYER_BUILDERS,
      grid: () => undefined,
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
    });
    world.update(input);
    const kinds = scene.getObjectByName('world-sketch')?.children.map((c) => c.type);
    expect(kinds).toEqual(['Line', 'Mesh']);
  });
});
