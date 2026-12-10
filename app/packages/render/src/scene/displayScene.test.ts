import { afterEach, describe, expect, it, vi } from 'vitest';
import { Scene, type Group, type Mesh } from 'three';
import {
  createDocumentStore,
  createTimeCursorStore,
  isFeatureEnabled,
  resetFeatureFlags,
  setFeatureFlagOverride,
  type CameraState,
} from '@3da/core';
import {
  createDisplayScene,
  createDisplaySceneLoop,
  createIdentityMat4,
  mat4Equals,
  writeRotationZMat4,
  writeTranslationMat4,
} from './displayScene';
import { createRetainedSolids } from './retainedSolids';
import { createRetainedWorldScene, DEFAULT_WORLD_LAYER_BUILDERS } from './retainedWorldScene';
import type { WorldSceneInput } from './worldSceneDiff';
import type { WorldSolidMesh } from './worldSolids';

const v = (x: number, y: number, z: number) => ({ x, y, z });

function makeSolid(handleId: string, meshVersion = 'v1'): WorldSolidMesh {
  return {
    handleId,
    featureId: `feat-${handleId}`,
    mesh: {
      meshVersion,
      positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      triangleCount: 2,
      faceGroups: [{ start: 0, count: 2, faceId: 1 }],
      edgePositionsMm: new Float32Array([0, 0, 0, 10, 0, 0]),
    },
  };
}

const camera: CameraState = {
  position: v(100, -100, 100),
  target: v(0, 0, 0),
  up: v(0, 0, 1),
  projection: 'perspective',
  zoom: 1,
};

function makeInput(solids: readonly WorldSolidMesh[]): WorldSceneInput {
  return {
    camera,
    viewport: { width: 1280, height: 720 },
    frame: { origin: v(0, 0, 0), normal: v(0, 0, 1), xAxis: v(1, 0, 0), yAxis: v(0, 1, 0) },
    gridSizeMm: 10,
    lines: [],
    polylines: [],
    points: [],
    solids,
  };
}

function createNodeWorld(scene: Scene) {
  return createRetainedWorldScene(scene, {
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
}

afterEach(() => {
  resetFeatureFlags();
});

describe('DisplayScene and mat4 helpers', () => {
  it('validates mat4 length and mutates translation/rotation matrices in place', () => {
    const id = createIdentityMat4();
    expect(id).toHaveLength(16);
    expect(id[0]).toBe(1);
    expect(id[5]).toBe(1);
    expect(id[10]).toBe(1);
    expect(id[15]).toBe(1);

    const m = createIdentityMat4();
    const returned = writeTranslationMat4(m, 12, -4, 7.5);
    expect(returned).toBe(m);
    expect(m[12]).toBe(12);
    expect(m[13]).toBe(-4);
    expect(m[14]).toBe(7.5);
    expect(mat4Equals(m, id)).toBe(false);

    writeRotationZMat4(m, Math.PI / 2, 3, 4, 5);
    expect(m[0]).toBeCloseTo(0, 5);
    expect(m[1]).toBeCloseTo(1, 5);
    expect(m[4]).toBeCloseTo(-1, 5);
    expect(m[5]).toBeCloseTo(0, 5);
    expect(m[12]).toBe(3);
    expect(m[13]).toBe(4);
    expect(m[14]).toBe(5);

    expect(() => writeTranslationMat4(new Float32Array(9), 1, 2, 3)).toThrow(RangeError);
  });

  it('syncs bodies, mutates mat4 in place, deduplicates unchanged updates, and toggles visibility', () => {
    const ds = createDisplayScene();
    const sA = makeSolid('body-a', 'v1');
    const sB = makeSolid('body-b', 'v1');

    expect(
      ds.syncBodies([
        { id: sA.handleId, meshRef: sA.mesh },
        { id: sB.handleId, meshRef: sB.mesh },
      ]),
    ).toEqual({ added: 2, removed: 0, meshUpdated: 0 });
    expect(ds.isDirty()).toBe(true);
    ds.clearDirty();

    const bodyARef = ds.getBody('body-a');
    expect(bodyARef).toBeDefined();
    const bufferRef = bodyARef?.transform;

    const listener = vi.fn();
    ds.subscribe(listener);

    const scratch = createIdentityMat4();
    writeTranslationMat4(scratch, 25, 0, 0);
    expect(ds.setBodyTransform('body-a', scratch)).toBe(true);
    expect(ds.getBody('body-a')?.transform).toBe(bufferRef);
    expect(ds.getBody('body-a')?.transform[12]).toBe(25);
    expect(ds.isDirty()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    // Identical transform is a no-op
    expect(ds.setBodyTransform('body-a', scratch)).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);

    // Visibility toggles and deduplicates
    expect(ds.setBodyVisibility('body-a', false)).toBe(true);
    expect(ds.getBody('body-a')?.visible).toBe(false);
    expect(ds.setBodyVisibility('body-a', false)).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);

    // Re-syncing retained bodies preserves transforms and visibility while updating meshRef
    const sA2 = makeSolid('body-a', 'v2');
    expect(ds.syncBodies([{ id: sA2.handleId, meshRef: sA2.mesh }])).toEqual({
      added: 0,
      removed: 1,
      meshUpdated: 1,
    });
    expect(ds.getBody('body-a')?.transform).toBe(bufferRef);
    expect(ds.getBody('body-a')?.transform[12]).toBe(25);
    expect(ds.getBody('body-a')?.visible).toBe(false);
    expect(ds.getBody('body-b')).toBeUndefined();
  });

  it('defaults displaySceneCursor flag to true and keeps applyDisplayScene as a no-op when off', () => {
    expect(isFeatureEnabled('displaySceneCursor')).toBe(true);
    setFeatureFlagOverride('displaySceneCursor', false);
    const scene = new Scene();
    const world = createNodeWorld(scene);
    const sA = makeSolid('body-a');
    world.update(makeInput([sA]));

    const ds = createDisplayScene();
    ds.syncBodies([{ id: sA.handleId, meshRef: sA.mesh }]);
    ds.setBodyTransform('body-a', writeTranslationMat4(createIdentityMat4(), 40, 0, 0));

    expect(world.applyDisplayScene(ds)).toEqual({ transformsApplied: 0, visibilityChanged: 0 });
    const solidsGroup = scene.getObjectByName('world-solids') as Group;
    const rootA = solidsGroup.children[1] as Group;
    expect(rootA.matrix.elements[12]).toBe(0);
    expect(rootA.matrixAutoUpdate).toBe(true);
    world.dispose();
  });

  it('performs 0 geometry rebuilds across 100 scrub + playback transform ticks with 0 undo/autosave/React renders', () => {
    setFeatureFlagOverride('displaySceneCursor', true);

    const scene = new Scene();
    const world = createNodeWorld(scene);
    const sA = makeSolid('body-a', 'a-v1');
    const sB = makeSolid('body-b', 'b-v1');
    const ds = createDisplayScene();
    const cursor = createTimeCursorStore({ durationSec: 10, loop: true, speed: 1 });
    const docStore = createDocumentStore();
    const onDocChange = vi.fn();
    const onReactRender = vi.fn();
    docStore.on('change', onDocChange);

    world.update({ ...makeInput([sA, sB]), displayScene: ds });

    const solidsGroup = scene.getObjectByName('world-solids') as Group;
    const rootA = solidsGroup.children[1] as Group;
    const rootB = solidsGroup.children[2] as Group;
    const meshA = rootA.children[0] as Mesh;
    const meshB = rootB.children[0] as Mesh;
    const geomA = meshA.geometry;
    const geomB = meshB.geometry;
    const disposeSpyA = vi.spyOn(geomA, 'dispose');
    const disposeSpyB = vi.spyOn(geomB, 'dispose');

    let nextHandle = 1;
    let clockMs = 0;
    const pendingFrames = new Map<number, (nowMs: number) => void>();
    const scheduledHandles: number[] = [];
    const cancelledHandles: number[] = [];
    const scratch = createIdentityMat4();
    let renderCalls = 0;

    const loop = createDisplaySceneLoop({
      cursor,
      displayScene: ds,
      evaluateAtTime: (timeSec, target) => {
        writeRotationZMat4(scratch, timeSec * 0.5, timeSec * 10, 0, 0);
        target.setBodyTransform('body-b', scratch);
      },
      onRender: () => {
        world.applyDisplayScene(ds);
        renderCalls += 1;
      },
      requestFrame: (cb) => {
        const id = nextHandle;
        nextHandle += 1;
        scheduledHandles.push(id);
        pendingFrames.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        cancelledHandles.push(id);
        pendingFrames.delete(id);
      },
      nowMs: () => clockMs,
    });

    // 50 paused scrub ticks: zero rAF loop scheduled, single on-demand render per scrub
    for (let i = 1; i <= 50; i += 1) {
      cursor.setTime(i * 0.05);
    }
    expect(scheduledHandles).toHaveLength(0);
    expect(loop.isRunning()).toBe(false);
    expect(renderCalls).toBe(50);

    // Start playback: continuous loop runs ONLY while playing
    cursor.play();
    expect(loop.isRunning()).toBe(true);
    expect(scheduledHandles).toHaveLength(1);

    // 50 playback ticks (total = 100 transform ticks)
    for (let i = 0; i < 50; i += 1) {
      clockMs += 20;
      const [firstEntry] = [...pendingFrames.entries()];
      expect(firstEntry).toBeDefined();
      if (!firstEntry) break;
      const [id, cb] = firstEntry;
      pendingFrames.delete(id);
      cb(clockMs);
    }
    expect(renderCalls).toBe(100);
    expect(loop.isRunning()).toBe(true);

    // Pause cancels pending rAF frame immediately
    cursor.pause();
    expect(loop.isRunning()).toBe(false);
    expect(pendingFrames.size).toBe(0);
    expect(cancelledHandles.length).toBeGreaterThanOrEqual(1);

    // Verify zero geometry rebuilds and zero React/undo/autosave side effects
    expect(rootA.children[0]).toBe(meshA);
    expect(rootB.children[0]).toBe(meshB);
    expect(meshA.geometry).toBe(geomA);
    expect(meshB.geometry).toBe(geomB);
    expect(disposeSpyA).not.toHaveBeenCalled();
    expect(disposeSpyB).not.toHaveBeenCalled();
    expect(onDocChange).not.toHaveBeenCalled();
    expect(docStore.canUndo()).toBe(false);
    expect(onReactRender).not.toHaveBeenCalled();

    // Final transform on body-b matches timeSec = 2.5 + 50 * 0.02 = 3.5s
    const expectedTime = cursor.getState().timeSec;
    expect(expectedTime).toBeCloseTo(3.5, 5);
    const expectedMat = writeRotationZMat4(
      createIdentityMat4(),
      expectedTime * 0.5,
      expectedTime * 10,
      0,
      0,
    );
    expect(rootB.matrixAutoUpdate).toBe(false);
    expect(mat4Equals(rootB.matrix.elements, expectedMat)).toBe(true);

    // Visibility toggles in place while paused with 0 geometry rebuilds
    ds.setBodyVisibility('body-a', false);
    expect(renderCalls).toBe(101);
    expect(rootA.visible).toBe(false);
    expect(disposeSpyA).not.toHaveBeenCalled();

    // Non-looping playback auto-stops when reaching durationSec
    cursor.setLoop(false);
    cursor.setTime(9.99);
    cursor.play();
    expect(loop.isRunning()).toBe(true);
    clockMs += 50;
    const [endEntry] = [...pendingFrames.entries()];
    if (endEntry) {
      pendingFrames.delete(endEntry[0]);
      endEntry[1](clockMs);
    }
    expect(cursor.getState().playing).toBe(false);
    expect(loop.isRunning()).toBe(false);

    loop.dispose();
    world.dispose();
  });
});
