import { afterEach, describe, expect, it, vi } from 'vitest';
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import {
  isFeatureEnabled,
  resetFeatureFlags,
  setFeatureFlagOverride,
  type CameraState,
} from '@3da/core';
import { pickSolidElement, pickSolidStack } from './solidElementPick';
import {
  isSolidPickBvhReady,
  scheduleSolidPickBvh,
  solidPickMetadata,
  tryGetSolidPickIndex,
} from './solidPickIndex';
import {
  getBvhWorkerStats,
  resetBvhWorkerStats,
  setBvhWorkerFactoryForTest,
  waitForPendingBvhBuilds,
  type BvhWorkerLike,
} from './bvhWorkerClient';
import { bodySelectionMarks } from './selectionMarksData';
import type { WorldSolidMesh, WorldSolidMeshData } from './worldSolids';

function makeCubeSolid(handleId = 'cube'): WorldSolidMesh {
  const s = 20;
  const corners = [
    [0, 0, 0],
    [s, 0, 0],
    [s, s, 0],
    [0, s, 0],
    [0, 0, s],
    [s, 0, s],
    [s, s, s],
    [0, s, s],
  ];
  const quads = [
    [0, 3, 2, 1],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
    [1, 2, 6, 5],
    [3, 0, 4, 7],
  ];
  const indices: number[] = [];
  for (const [a, b, c, d] of quads) indices.push(a ?? 0, b ?? 0, c ?? 0, a ?? 0, c ?? 0, d ?? 0);
  const edgePairs = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  const edgePos: number[] = [];
  for (const [a, b] of edgePairs) {
    edgePos.push(...(corners[a ?? 0] ?? []), ...(corners[b ?? 0] ?? []));
  }
  return {
    handleId,
    featureId: 'f',
    mesh: {
      positionsMm: new Float32Array(corners.flat()),
      normals: new Float32Array(24),
      indices: new Uint32Array(indices),
      triangleCount: 12,
      faceGroups: quads.map((_, i) => ({ start: i * 2, count: 2, faceId: 10 + i })),
      edgePositionsMm: new Float32Array(edgePos),
      edgeGroups: edgePairs.map((_, i) => ({ start: i * 2, count: 2, edgeId: 100 + i })),
    },
  };
}

function makeLargeSphereMeshData(triangles = 24_000): WorldSolidMeshData {
  const segs = Math.max(12, Math.round(Math.sqrt(triangles / 2)));
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segs; i += 1) {
    const phi = (i / segs) * Math.PI;
    for (let j = 0; j <= segs; j += 1) {
      const theta = (j / segs) * Math.PI * 2;
      positions.push(
        20 * Math.sin(phi) * Math.cos(theta),
        20 * Math.sin(phi) * Math.sin(theta),
        20 * Math.cos(phi),
      );
    }
  }
  for (let i = 0; i < segs; i += 1) {
    for (let j = 0; j < segs; j += 1) {
      const a = i * (segs + 1) + j;
      const b = a + segs + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return {
    positionsMm: new Float32Array(positions),
    normals: new Float32Array(positions.length),
    indices: new Uint32Array(indices),
    triangleCount: indices.length / 3,
  };
}

const VIEWPORT = { width: 800, height: 600 };
const CAMERA: CameraState = {
  position: { x: 80, y: -60, z: 70 },
  target: { x: 10, y: 10, z: 10 },
  up: { x: 0, y: 0, z: 1 },
  projection: 'perspective',
  zoom: 1,
};

function createControllableMockWorker() {
  let onMessage: ((ev: Event) => void) | null = null;
  let onError: ((ev: Event) => void) | null = null;
  const pendingReplies: (() => void)[] = [];
  let terminated = false;

  const worker: BvhWorkerLike = {
    addEventListener: (type, listener) => {
      if (type === 'message') onMessage = listener;
      if (type === 'error') onError = listener;
    },
    removeEventListener: () => undefined,
    postMessage: (msg) => {
      pendingReplies.push(() => {
        if (terminated) return;
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(msg.positions, 3));
        geometry.setIndex(new BufferAttribute(msg.indices, 1));
        const bvh = new MeshBVH(geometry, { indirect: true });
        const serialized = MeshBVH.serialize(bvh, { cloneBuffers: false });
        onMessage?.({ data: { id: msg.id, ok: true, serialized } } as unknown as Event);
      });
    },
    terminate: () => {
      terminated = true;
    },
  };

  return {
    worker,
    flushOne: () => pendingReplies.shift()?.(),
    triggerError: () => {
      onError?.(new Event('error'));
    },
  };
}

afterEach(() => {
  resetFeatureFlags();
  setBvhWorkerFactoryForTest(null);
  resetBvhWorkerStats();
});

describe('P1-C bvhWorker', () => {
  it('defaults bvhWorker to true and builds BVH synchronously only when disabled', () => {
    expect(isFeatureEnabled('bvhWorker')).toBe(true);
    setFeatureFlagOverride('bvhWorker', false);
    const solid = makeCubeSolid();
    expect(getBvhWorkerStats(false).mode).toBe('main-thread');
    const idx = tryGetSolidPickIndex(solid.mesh);
    expect(idx).not.toBeNull();
    expect(isSolidPickBvhReady(solid.mesh)).toBe(true);
  });

  it('falls back to bounding-box picks while pending (< 16ms) and matches exact face/body picks after worker finishes', async () => {
    setFeatureFlagOverride('bvhWorker', true);
    const mock = createControllableMockWorker();
    const factorySpy = vi.fn(() => mock.worker);
    setBvhWorkerFactoryForTest(factorySpy);

    const solid = makeCubeSolid();
    const originalIndices = [...solid.mesh.indices];
    expect(isSolidPickBvhReady(solid.mesh)).toBe(false);

    // Scheduling multiple times only queues once per tessellation.
    scheduleSolidPickBvh(solid.mesh);
    scheduleSolidPickBvh(solid.mesh);
    expect(factorySpy).toHaveBeenCalledTimes(1);
    expect(tryGetSolidPickIndex(solid.mesh)).toBeNull();

    // Vertex/selection marks read metadata without triggering sync MeshBVH.
    const marks = bodySelectionMarks(solid, 'vertex', [], []);
    expect(marks.vertexDots.length).toBe(8 * 3);
    expect(isSolidPickBvhReady(solid.mesh)).toBe(false);

    // Fallback pick intersects bbox quickly without building synchronous BVH.
    const fallbackHit = pickSolidElement({
      camera: CAMERA,
      viewport: VIEWPORT,
      pointerPx: { x: 400, y: 300 },
      solids: [solid],
      filters: { body: true, face: true, edge: false, vertex: false },
    });
    expect(fallbackHit).not.toBeNull();
    expect(getBvhWorkerStats(true).fallbackBoxPickCount).toBe(1);
    expect(isSolidPickBvhReady(solid.mesh)).toBe(false);

    // Flush worker reply and confirm exact BVH face/stack picking matches + indices intact.
    mock.flushOne();
    await waitForPendingBvhBuilds();
    expect(isSolidPickBvhReady(solid.mesh)).toBe(true);
    expect(getBvhWorkerStats(true).readyCount).toBe(1);
    expect([...solid.mesh.indices]).toEqual(originalIndices);

    const exactHit = pickSolidElement({
      camera: CAMERA,
      viewport: VIEWPORT,
      pointerPx: { x: 400, y: 300 },
      solids: [solid],
      filters: { body: true, face: true, edge: false, vertex: false },
    });
    expect(exactHit).toMatchObject({ kind: 'face', handleId: 'cube' });
    expect(exactHit?.faceId).toBeDefined();

    const stack = pickSolidStack({
      camera: CAMERA,
      viewport: VIEWPORT,
      pointerPx: { x: 400, y: 300 },
      solids: [solid],
    });
    expect(stack.some((h) => h.kind === 'face' && h.faceId !== undefined)).toBe(true);
    expect(stack.some((h) => h.kind === 'body')).toBe(true);
  });

  it('completes first pick via bbox fallback in under 16ms on a large mesh while worker is pending', () => {
    setFeatureFlagOverride('bvhWorker', true);
    const mock = createControllableMockWorker();
    setBvhWorkerFactoryForTest(() => mock.worker);

    const largeMesh = makeLargeSphereMeshData(50_000);
    const largeSolid: WorldSolidMesh = { handleId: 'big-sphere', featureId: 'f', mesh: largeMesh };
    solidPickMetadata(largeMesh); // pre-warm bbox as retainedSolids does on createBody
    scheduleSolidPickBvh(largeMesh);

    const start = performance.now();
    const hit = pickSolidElement({
      camera: {
        position: { x: 0, y: -120, z: 0 },
        target: { x: 0, y: 0, z: 0 },
        up: { x: 0, y: 0, z: 1 },
        projection: 'perspective',
        zoom: 1,
      },
      viewport: VIEWPORT,
      pointerPx: { x: 400, y: 300 },
      solids: [largeSolid],
      filters: { body: true, face: true, edge: false },
    });
    const elapsedMs = performance.now() - start;

    expect(hit).not.toBeNull();
    expect(hit?.pointMm).toBeDefined();
    expect(Vector3).toBeDefined();
    expect(elapsedMs).toBeLessThan(16);
    expect(isSolidPickBvhReady(largeMesh)).toBe(false);
  });

  it('falls back gracefully to main-thread sync build when worker errors', async () => {
    setFeatureFlagOverride('bvhWorker', true);
    const mock = createControllableMockWorker();
    setBvhWorkerFactoryForTest(() => mock.worker);

    const solid = makeCubeSolid();
    scheduleSolidPickBvh(solid.mesh);
    mock.triggerError();
    await waitForPendingBvhBuilds();

    expect(getBvhWorkerStats(true).mode).toBe('main-thread');
    const idx = tryGetSolidPickIndex(solid.mesh);
    expect(idx).not.toBeNull();
    expect(isSolidPickBvhReady(solid.mesh)).toBe(true);
  });
});
