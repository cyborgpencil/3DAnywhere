import type { Object3D } from 'three';
import type { TimeCursorStore, Unsubscribe } from '@3da/core';
import type { WorldSolidMeshData } from './worldSolids';

const MAT4_LENGTH = 16;

export type DisplayBodyInput = {
  readonly id: string;
  readonly meshRef: WorldSolidMeshData;
  readonly transform?: Float32Array | undefined;
  readonly visible?: boolean | undefined;
};

export type DisplayBodyState = {
  readonly id: string;
  readonly meshRef: WorldSolidMeshData;
  readonly transform: Float32Array;
  readonly visible: boolean;
};

export type DisplaySceneSyncResult = {
  readonly added: number;
  readonly removed: number;
  readonly meshUpdated: number;
};

export type DisplaySceneApplyStats = {
  readonly transformsApplied: number;
  readonly visibilityChanged: number;
};

export type DisplayScene = {
  readonly syncBodies: (bodies: readonly DisplayBodyInput[]) => DisplaySceneSyncResult;
  readonly setBodyTransform: (id: string, mat4: Float32Array) => boolean;
  readonly setBodyVisibility: (id: string, visible: boolean) => boolean;
  readonly getBody: (id: string) => DisplayBodyState | undefined;
  readonly listBodies: () => readonly DisplayBodyState[];
  readonly getDirtyRevision: () => number;
  readonly isDirty: () => boolean;
  readonly clearDirty: () => void;
  readonly applyToObjectMap: (objects: ReadonlyMap<string, Object3D>) => DisplaySceneApplyStats;
  readonly subscribe: (listener: () => void) => Unsubscribe;
  readonly clear: () => void;
};

export type DisplaySceneLoopOptions = {
  readonly cursor: TimeCursorStore;
  readonly displayScene: DisplayScene;
  readonly evaluateAtTime?: ((timeSec: number, displayScene: DisplayScene) => void) | undefined;
  readonly onRender: () => void;
  readonly requestFrame?: ((callback: (nowMs: number) => void) => number) | undefined;
  readonly cancelFrame?: ((handle: number) => void) | undefined;
  readonly nowMs?: (() => number) | undefined;
};

export type DisplaySceneLoop = {
  readonly isRunning: () => boolean;
  readonly dispose: () => void;
};

type MutableDisplayBody = {
  readonly id: string;
  meshRef: WorldSolidMeshData;
  readonly transform: Float32Array;
  visible: boolean;
};

function assertMat4(mat4: Float32Array): void {
  if (mat4.length !== MAT4_LENGTH) {
    throw new RangeError(
      `Expected 16-element Float32Array mat4, received length ${String(mat4.length)}.`,
    );
  }
}

/** Allocates a column-major 4x4 identity matrix (`Float32Array` of 16 elements). */
export function createIdentityMat4(): Float32Array {
  const out = new Float32Array(MAT4_LENGTH);
  out[0] = 1;
  out[5] = 1;
  out[10] = 1;
  out[15] = 1;
  return out;
}

/** Returns true when two 16-element column-major matrices have identical entries. */
export function mat4Equals(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length < MAT4_LENGTH || b.length < MAT4_LENGTH) {
    return false;
  }
  for (let i = 0; i < MAT4_LENGTH; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

/** Writes a column-major translation matrix into `out` in place. */
export function writeTranslationMat4(
  out: Float32Array,
  x: number,
  y: number,
  z: number,
): Float32Array {
  assertMat4(out);
  out.fill(0);
  out[0] = 1;
  out[5] = 1;
  out[10] = 1;
  out[12] = x;
  out[13] = y;
  out[14] = z;
  out[15] = 1;
  return out;
}

/** Writes a column-major Z-axis rotation + translation matrix into `out` in place. */
export function writeRotationZMat4(
  out: Float32Array,
  angleRad: number,
  tx = 0,
  ty = 0,
  tz = 0,
): Float32Array {
  assertMat4(out);
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  out.fill(0);
  out[0] = c;
  out[1] = s;
  out[4] = -s;
  out[5] = c;
  out[10] = 1;
  out[12] = tx;
  out[13] = ty;
  out[14] = tz;
  out[15] = 1;
  return out;
}

function sameMeshRef(a: WorldSolidMeshData, b: WorldSolidMeshData): boolean {
  if (a === b) return true;
  return a.meshVersion !== undefined && a.meshVersion === b.meshVersion;
}

function applyEntryToObject(entry: MutableDisplayBody, obj: Object3D): DisplaySceneApplyStats {
  let transformsApplied = 0;
  let visibilityChanged = 0;
  if (obj.matrixAutoUpdate || !mat4Equals(obj.matrix.elements, entry.transform)) {
    obj.matrixAutoUpdate = false;
    obj.matrix.fromArray(entry.transform);
    obj.matrixWorldNeedsUpdate = true;
    transformsApplied = 1;
  }
  if (obj.visible !== entry.visible) {
    obj.visible = entry.visible;
    visibilityChanged = 1;
  }
  return { transformsApplied, visibilityChanged };
}

function syncExistingEntry(entry: MutableDisplayBody, body: DisplayBodyInput): boolean {
  let meshUpdated = false;
  if (!sameMeshRef(entry.meshRef, body.meshRef)) {
    entry.meshRef = body.meshRef;
    meshUpdated = true;
  }
  if (body.transform !== undefined) {
    assertMat4(body.transform);
    if (!mat4Equals(entry.transform, body.transform)) {
      entry.transform.set(body.transform);
    }
  }
  if (body.visible !== undefined) {
    entry.visible = body.visible;
  }
  return meshUpdated;
}

function syncBodyMap(
  bodies: Map<string, MutableDisplayBody>,
  nextBodies: readonly DisplayBodyInput[],
): DisplaySceneSyncResult {
  let added = 0;
  let removed = 0;
  let meshUpdated = 0;
  const wanted = new Set(nextBodies.map((b) => b.id));
  for (const id of [...bodies.keys()]) {
    if (!wanted.has(id)) {
      bodies.delete(id);
      removed += 1;
    }
  }
  for (const body of nextBodies) {
    const existing = bodies.get(body.id);
    if (existing) {
      if (syncExistingEntry(existing, body)) meshUpdated += 1;
      continue;
    }
    const transform = createIdentityMat4();
    if (body.transform !== undefined) {
      assertMat4(body.transform);
      transform.set(body.transform);
    }
    bodies.set(body.id, {
      id: body.id,
      meshRef: body.meshRef,
      transform,
      visible: body.visible ?? true,
    });
    added += 1;
  }
  return { added, removed, meshUpdated };
}

function applyBodiesToObjects(
  bodies: ReadonlyMap<string, MutableDisplayBody>,
  objects: ReadonlyMap<string, Object3D>,
): DisplaySceneApplyStats {
  let transformsApplied = 0;
  let visibilityChanged = 0;
  for (const [id, entry] of bodies) {
    const obj = objects.get(id);
    if (!obj) continue;
    const delta = applyEntryToObject(entry, obj);
    transformsApplied += delta.transformsApplied;
    visibilityChanged += delta.visibilityChanged;
  }
  return { transformsApplied, visibilityChanged };
}

/**
 * Retained display-scene store holding per-body typed-array mesh refs, in-place 16-element
 * `mat4` transforms, and visibility flags without touching document undo or geometry buffers.
 */
export function createDisplayScene(): DisplayScene {
  const bodies = new Map<string, MutableDisplayBody>();
  const listeners = new Set<() => void>();
  let revision = 0;
  let dirty = false;

  const notify = (): void => {
    for (const listener of [...listeners]) {
      listener();
    }
  };

  return {
    syncBodies: (nextBodies) => {
      const result = syncBodyMap(bodies, nextBodies);
      if (result.added > 0 || result.removed > 0 || result.meshUpdated > 0) {
        revision += 1;
        dirty = true;
      }
      return result;
    },
    setBodyTransform: (id, mat4) => {
      assertMat4(mat4);
      const entry = bodies.get(id);
      if (!entry || mat4Equals(entry.transform, mat4)) return false;
      entry.transform.set(mat4);
      revision += 1;
      dirty = true;
      notify();
      return true;
    },
    setBodyVisibility: (id, visible) => {
      const entry = bodies.get(id);
      if (!entry || entry.visible === visible) return false;
      entry.visible = visible;
      revision += 1;
      dirty = true;
      notify();
      return true;
    },
    getBody: (id) => bodies.get(id),
    listBodies: () => [...bodies.values()],
    getDirtyRevision: () => revision,
    isDirty: () => dirty,
    clearDirty: () => {
      dirty = false;
    },
    applyToObjectMap: (objects) => applyBodiesToObjects(bodies, objects),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    clear: () => {
      if (bodies.size === 0) return;
      bodies.clear();
      revision += 1;
      dirty = true;
      notify();
    },
  };
}

/**
 * Coordinates dirty-flag rendering with `TimeCursorStore` and `DisplayScene`:
 * a continuous rAF loop runs ONLY while `cursor.getState().playing` is true; scrubbing
 * while paused triggers single on-demand renders without scheduling a continuous loop.
 */
export function createDisplaySceneLoop(options: DisplaySceneLoopOptions): DisplaySceneLoop {
  const { cursor, displayScene, evaluateAtTime, onRender } = options;
  const requestFrame =
    options.requestFrame ?? ((cb: (nowMs: number) => void) => globalThis.requestAnimationFrame(cb));
  const cancelFrame =
    options.cancelFrame ??
    ((handle: number) => {
      globalThis.cancelAnimationFrame(handle);
    });
  const nowMs = options.nowMs ?? (() => performance.now());

  let rafHandle: number | null = null;
  let lastFrameMs: number | null = null;
  let lastTimeSec = cursor.getState().timeSec;
  let inTick = false;
  let disposed = false;

  const stopLoop = (): void => {
    if (rafHandle !== null) {
      cancelFrame(rafHandle);
      rafHandle = null;
    }
    lastFrameMs = null;
  };

  const scheduleNext = (): void => {
    if (disposed || rafHandle !== null || !cursor.getState().playing) return;
    if (lastFrameMs === null) lastFrameMs = nowMs();
    rafHandle = requestFrame(onFrame);
  };

  function onFrame(frameNowMs: number): void {
    rafHandle = null;
    if (disposed || !cursor.getState().playing) return;
    const dtSec = lastFrameMs === null ? 0 : Math.max(0, (frameNowMs - lastFrameMs) / 1000);
    lastFrameMs = frameNowMs;
    if (dtSec > 0) cursor.step(dtSec);
    scheduleNext();
  }

  const unsubCursor = cursor.subscribe((state) => {
    if (disposed) return;
    if (state.timeSec !== lastTimeSec) {
      lastTimeSec = state.timeSec;
      inTick = true;
      try {
        evaluateAtTime?.(state.timeSec, displayScene);
      } finally {
        inTick = false;
      }
      onRender();
    }
    if (state.playing) scheduleNext();
    else stopLoop();
  });

  const unsubScene = displayScene.subscribe(() => {
    if (!disposed && !inTick) onRender();
  });

  if (cursor.getState().playing) scheduleNext();

  return {
    isRunning: () => rafHandle !== null,
    dispose: () => {
      disposed = true;
      stopLoop();
      unsubCursor();
      unsubScene();
    },
  };
}
