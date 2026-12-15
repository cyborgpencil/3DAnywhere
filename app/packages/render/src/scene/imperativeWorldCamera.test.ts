import { describe, expect, it, vi } from 'vitest';
import { Scene, type Object3D } from 'three';
import { createDefaultCamera, createDocumentStore, createImperativeCameraHost } from '@3da/core';
import { createRetainedWorldScene, type WorldLayerBuilders } from './retainedWorldScene';
import type { WorldSceneInput } from './worldSceneDiff';

const v = (x: number, y: number, z: number) => ({ x, y, z });

function makeCountingBuilders(): { builders: WorldLayerBuilders; calls: Record<string, number> } {
  const calls: Record<string, number> = {
    grid: 0,
    images: 0,
    points: 0,
    sketch: 0,
    solids: 0,
    marks: 0,
    overlay: 0,
  };
  const bump =
    (name: string) =>
    (group: Object3D): void => {
      calls[name] = (calls[name] ?? 0) + 1;
      if (group.children.length === 0) group.add(new Scene());
    };
  const layerObj = (name: string) => (group: Object3D) => ({
    update: () => {
      calls[name] = (calls[name] ?? 0) + 1;
      if (group.children.length === 0) group.add(new Scene());
    },
    dispose: () => undefined,
  });
  return {
    builders: {
      grid: bump('grid'),
      images: layerObj('images'),
      points: layerObj('points'),
      sketch: bump('sketch'),
      solids: layerObj('solids'),
      marks: bump('marks'),
      overlay: bump('overlay'),
    },
    calls,
  };
}

describe('RetainedWorldScene.updateCamera with ImperativeCameraHost', () => {
  it('rebuilds zero geometry layers on camera moves and only overlay when moveGizmo is open', () => {
    const callbacks: (() => void)[] = [];
    const store = createDocumentStore(undefined, {
      batchCameraNotify: true,
      requestCameraFrame: (cb) => {
        callbacks.push(cb);
        return callbacks.length;
      },
      cancelCameraFrame: vi.fn(),
    });
    const host = createImperativeCameraHost(store);
    const scene = new Scene();
    const { builders, calls } = makeCountingBuilders();
    const world = createRetainedWorldScene(scene, builders);

    const baseCamera = createDefaultCamera();
    const baseInput: WorldSceneInput = {
      camera: baseCamera,
      viewport: { width: 1280, height: 720 },
      frame: { origin: v(0, 0, 0), normal: v(0, 0, 1), xAxis: v(1, 0, 0), yAxis: v(0, 1, 0) },
      gridSizeMm: 5,
      lines: [{ start: v(0, 0, 0), end: v(20, 0, 0) }],
      polylines: [],
      points: [],
    };
    world.update(baseInput);
    const baseline = { ...calls };

    let lastPlanRedraw = false;
    host.subscribeFrame((cam) => {
      lastPlanRedraw = world.updateCamera(cam).redraw;
    }, 'world');

    store.setCamera({ ...baseCamera, zoom: 1.8 }, { batch: true });
    callbacks[0]?.();
    expect(lastPlanRedraw).toBe(true);
    expect(calls).toEqual(baseline);

    world.update({
      ...baseInput,
      camera: host.getCamera(),
      moveGizmo: {
        mode: 'move',
        pivotMm: v(0, 0, 0),
        deltaMm: v(0, 0, 0),
        rotationDeg: v(0, 0, 0),
        scale: v(1, 1, 1),
        movingHandleIds: [],
        hoveredHandle: null,
        activeHandle: null,
        snapStepMm: null,
      },
    });
    const overlayAfterOpen = calls.overlay;
    const solidsAfterOpen = calls.solids;

    store.setCamera({ ...baseCamera, zoom: 2.4 }, { batch: true });
    callbacks[1]?.();
    expect(calls.overlay).toBe((overlayAfterOpen ?? 0) + 1);
    expect(calls.solids).toBe(solidsAfterOpen);
    host.dispose();
  });
});
