import { BufferAttribute, BufferGeometry } from 'three';
import { MeshBVH, type SerializedBVH } from 'three-mesh-bvh';
import type { BvhWorkerRequest, BvhWorkerResponse } from './bvhPick.worker';
import type { WorldSolidMeshData } from './worldSolids';

export type BvhWorkerMode = 'worker-sab' | 'worker-transfer' | 'main-thread';

export type BvhWorkerStats = {
  readonly enabled: boolean;
  readonly mode: BvhWorkerMode;
  readonly sharedArrayBuffer: boolean;
  readonly scheduledCount: number;
  readonly readyCount: number;
  readonly pendingCount: number;
  readonly fallbackBoxPickCount: number;
  readonly lastBuildMs: number;
};

export type BvhWorkerLike = {
  addEventListener: (type: 'message' | 'error', listener: (ev: Event) => void) => void;
  removeEventListener: (type: 'message' | 'error', listener: (ev: Event) => void) => void;
  postMessage: (message: BvhWorkerRequest, transfer?: Transferable[]) => void;
  terminate: () => void;
};

type QueuedJob = {
  readonly id: number;
  readonly mesh: WorldSolidMeshData;
  readonly startedAt: number;
  readonly onReady: (bvh: MeshBVH) => void;
  readonly resolve: () => void;
};

type ClientRuntime = {
  worker: BvhWorkerLike | null;
  unavailable: boolean;
  nextId: number;
  active: QueuedJob | null;
  readonly queue: QueuedJob[];
  readonly states: WeakMap<WorldSolidMeshData, 'pending' | 'ready' | 'failed'>;
  scheduledCount: number;
  readyCount: number;
  fallbackBoxPickCount: number;
  lastBuildMs: number;
};

let customWorkerFactory: (() => BvhWorkerLike) | null = null;
let runtime: ClientRuntime | null = null;

function isSabSupported(): boolean {
  const iso = (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated;
  return typeof SharedArrayBuffer !== 'undefined' && iso !== false;
}

function createDefaultBvhWorker(): BvhWorkerLike {
  return new Worker(new URL('./bvhPick.worker.ts', import.meta.url), {
    type: 'module',
    name: '3da-bvh-worker',
  }) as unknown as BvhWorkerLike;
}

function getRuntime(): ClientRuntime {
  runtime ??= {
    worker: null,
    unavailable: false,
    nextId: 1,
    active: null,
    queue: [],
    states: new WeakMap(),
    scheduledCount: 0,
    readyCount: 0,
    fallbackBoxPickCount: 0,
    lastBuildMs: 0,
  };
  return runtime;
}

function makeGeometry(mesh: WorldSolidMeshData): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(mesh.positionsMm, 3));
  geometry.setIndex(new BufferAttribute(mesh.indices, 1));
  return geometry;
}

function preparePayload(
  id: number,
  mesh: WorldSolidMeshData,
): { readonly msg: BvhWorkerRequest; readonly transfer: Transferable[] } {
  if (isSabSupported()) {
    const posSab = new SharedArrayBuffer(mesh.positionsMm.byteLength);
    const posView = new Float32Array(posSab);
    posView.set(mesh.positionsMm);
    const idxSab = new SharedArrayBuffer(mesh.indices.byteLength);
    const idxView = new Uint32Array(idxSab);
    idxView.set(mesh.indices);
    return { msg: { id, positions: posView, indices: idxView }, transfer: [] };
  }
  const positions = new Float32Array(mesh.positionsMm);
  const indices = new Uint32Array(mesh.indices);
  return { msg: { id, positions, indices }, transfer: [positions.buffer, indices.buffer] };
}

function failAllPending(rt: ClientRuntime): void {
  if (rt.active) {
    rt.states.set(rt.active.mesh, 'failed');
    rt.active.resolve();
    rt.active = null;
  }
  while (rt.queue.length > 0) {
    const job = rt.queue.shift();
    if (!job) continue;
    rt.states.set(job.mesh, 'failed');
    job.resolve();
  }
}

function handleMessage(rt: ClientRuntime, raw: unknown): void {
  const data = (raw as MessageEvent<BvhWorkerResponse>).data;
  const active = rt.active;
  if (!active || data.id !== active.id) return;
  rt.active = null;
  if (data.ok) {
    try {
      const bvh = MeshBVH.deserialize(data.serialized, makeGeometry(active.mesh), {
        setIndex: false,
      });
      rt.states.set(active.mesh, 'ready');
      rt.readyCount += 1;
      rt.lastBuildMs = Math.round((performance.now() - active.startedAt) * 100) / 100;
      active.onReady(bvh);
    } catch {
      rt.states.set(active.mesh, 'failed');
    }
  } else {
    rt.states.set(active.mesh, 'failed');
  }
  active.resolve();
  pumpNext(rt);
}

function ensureWorker(rt: ClientRuntime): BvhWorkerLike | null {
  if (rt.unavailable) return null;
  if (rt.worker) return rt.worker;
  if (!customWorkerFactory && typeof Worker === 'undefined') {
    rt.unavailable = true;
    return null;
  }
  try {
    const worker = customWorkerFactory ? customWorkerFactory() : createDefaultBvhWorker();
    worker.addEventListener('message', (ev) => {
      handleMessage(rt, ev);
    });
    worker.addEventListener('error', () => {
      rt.unavailable = true;
      failAllPending(rt);
    });
    rt.worker = worker;
    return worker;
  } catch {
    rt.unavailable = true;
    return null;
  }
}

function pumpNext(rt: ClientRuntime): void {
  if (rt.active || rt.queue.length === 0) return;
  const worker = ensureWorker(rt);
  if (!worker) {
    failAllPending(rt);
    return;
  }
  const job = rt.queue.shift();
  if (!job) return;
  rt.active = job;
  try {
    const payload = preparePayload(job.id, job.mesh);
    worker.postMessage(payload.msg, payload.transfer);
  } catch {
    rt.unavailable = true;
    failAllPending(rt);
  }
}

export function canUseBvhWorker(): boolean {
  const rt = getRuntime();
  if (rt.unavailable) return false;
  return Boolean(customWorkerFactory) || typeof Worker !== 'undefined';
}

export function scheduleBvhWorkerBuild(
  mesh: WorldSolidMeshData,
  onReady: (bvh: MeshBVH) => void,
): Promise<void> {
  const rt = getRuntime();
  const state = rt.states.get(mesh);
  if (state === 'pending' || state === 'ready' || rt.unavailable) {
    return Promise.resolve();
  }
  rt.states.set(mesh, 'pending');
  rt.scheduledCount += 1;
  return new Promise<void>((resolve) => {
    rt.queue.push({ id: rt.nextId++, mesh, startedAt: performance.now(), onReady, resolve });
    pumpNext(rt);
  });
}

export function recordFallbackBoxPick(): void {
  const rt = getRuntime();
  rt.fallbackBoxPickCount += 1;
}

export function getBvhWorkerStats(enabled: boolean): BvhWorkerStats {
  const rt = getRuntime();
  const sab = isSabSupported();
  const mode: BvhWorkerMode =
    !enabled || rt.unavailable ? 'main-thread' : sab ? 'worker-sab' : 'worker-transfer';
  return {
    enabled,
    mode,
    sharedArrayBuffer: sab,
    scheduledCount: rt.scheduledCount,
    readyCount: rt.readyCount,
    pendingCount: (rt.active ? 1 : 0) + rt.queue.length,
    fallbackBoxPickCount: rt.fallbackBoxPickCount,
    lastBuildMs: rt.lastBuildMs,
  };
}

export function waitForPendingBvhBuilds(): Promise<void> {
  const rt = getRuntime();
  if (!rt.active && rt.queue.length === 0) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const check = () => {
      if (!rt.active && rt.queue.length === 0) resolve();
      else setTimeout(check, 10);
    };
    setTimeout(check, 10);
  });
}

export function resetBvhWorkerStats(): void {
  const rt = getRuntime();
  rt.scheduledCount = 0;
  rt.readyCount = 0;
  rt.fallbackBoxPickCount = 0;
  rt.lastBuildMs = 0;
}

export function setBvhWorkerFactoryForTest(factory: (() => BvhWorkerLike) | null): void {
  resetBvhWorkerForTest();
  customWorkerFactory = factory;
}

export function resetBvhWorkerForTest(): void {
  if (runtime?.worker) {
    try {
      runtime.worker.terminate();
    } catch {
      // ignore
    }
  }
  if (runtime) failAllPending(runtime);
  runtime = null;
}

export type { SerializedBVH };
