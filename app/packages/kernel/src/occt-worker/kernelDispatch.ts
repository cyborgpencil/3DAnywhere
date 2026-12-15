import { isKernelError, KernelError } from '../api/types';
import type {
  KernelMeshData,
  KernelOpKind,
  KernelRequestId,
  KernelRequestLane,
  KernelWorkerRequestMessage,
  KernelWorkerResponseMessage,
} from '../protocol/types';
import { runRebuild } from './solidRebuild';
import { runMeasureElement } from './solidMeasure';
import { runBoolean, runExtrude, createSolidSession, disposeSolidSession } from './solidSession';
import {
  runExportMesh,
  runExportStep,
  runImportStep,
  runTessellate,
  runTessellateBatch,
} from './solidIo';
import { runImportIges } from './solidIges';

const session = createSolidSession();
const cancelledIds = new Set<KernelRequestId>();

export function cancelKernelRequest(requestId: KernelRequestId): void {
  cancelledIds.add(requestId);
}

export function disposeKernelSession(): void {
  disposeSolidSession(session);
  cancelledIds.clear();
}

function isCancelled(requestId: KernelRequestId): boolean {
  return cancelledIds.has(requestId);
}

function pushMeshTransferables(
  mesh: KernelMeshData,
  seen: Set<ArrayBuffer>,
  buffers: Transferable[],
): void {
  const candidates: (ArrayBufferLike | undefined)[] = [
    mesh.positionsMm.buffer,
    mesh.normals.buffer,
    mesh.indices.buffer,
    mesh.vertexFaceIds?.buffer,
    mesh.edgePositionsMm?.buffer,
  ];
  for (const buf of candidates) {
    if (!(buf instanceof ArrayBuffer) || seen.has(buf)) continue;
    seen.add(buf);
    buffers.push(buf);
  }
}

export function transferablesOf(message: KernelWorkerResponseMessage): Transferable[] {
  if (message.kind !== 'result') {
    return [];
  }
  const buffers: Transferable[] = [];
  const seen = new Set<ArrayBuffer>();
  if (message.op === 'tessellate') {
    pushMeshTransferables(message.payload.mesh, seen, buffers);
  }
  if (message.op === 'tessellateBatch') {
    for (const mesh of message.payload.meshes) {
      pushMeshTransferables(mesh, seen, buffers);
    }
  }
  if (message.op === 'exportStep') {
    buffers.push(message.payload.bytes.buffer);
  }
  if (message.op === 'exportMesh') {
    buffers.push(message.payload.bytes.buffer);
  }
  return buffers;
}

type PostFn = (message: KernelWorkerResponseMessage, transfer?: Transferable[]) => void;

function postProgress(
  post: PostFn,
  requestId: KernelRequestId,
  lane: KernelRequestLane,
  op: KernelOpKind,
  fraction: number,
): void {
  post({
    kind: 'progress',
    event: { requestId, lane, op, fraction },
  });
}

async function executeIoOrMeasureOp(
  request: Extract<
    KernelWorkerRequestMessage,
    {
      kind: 'request';
      op: 'importStep' | 'importIges' | 'exportStep' | 'exportMesh' | 'measureElement';
    }
  >,
): Promise<Extract<KernelWorkerResponseMessage, { kind: 'result' }>> {
  switch (request.op) {
    case 'importStep':
      return {
        kind: 'result',
        requestId: request.requestId,
        op: 'importStep',
        payload: await runImportStep(session, request.payload),
      };
    case 'importIges':
      return {
        kind: 'result',
        requestId: request.requestId,
        op: 'importIges',
        payload: runImportIges(session, request.payload),
      };
    case 'exportStep':
      return {
        kind: 'result',
        requestId: request.requestId,
        op: 'exportStep',
        payload: await runExportStep(session, request.payload),
      };
    case 'exportMesh':
      return {
        kind: 'result',
        requestId: request.requestId,
        op: 'exportMesh',
        payload: runExportMesh(session, request.payload),
      };
    case 'measureElement':
      return {
        kind: 'result',
        requestId: request.requestId,
        op: 'measureElement',
        payload: runMeasureElement(session, request.payload),
      };
  }
}

async function executeOp(
  request: Extract<KernelWorkerRequestMessage, { kind: 'request' }>,
): Promise<Extract<KernelWorkerResponseMessage, { kind: 'result' }>> {
  switch (request.op) {
    case 'extrude':
      return {
        kind: 'result',
        requestId: request.requestId,
        op: 'extrude',
        payload: runExtrude(session, request.payload),
      };
    case 'boolean':
      return {
        kind: 'result',
        requestId: request.requestId,
        op: 'boolean',
        payload: runBoolean(session, request.payload),
      };
    case 'rebuild':
      return {
        kind: 'result',
        requestId: request.requestId,
        op: 'rebuild',
        payload: runRebuild(
          session,
          request.payload,
          (fraction) => {
            postProgress(pendingPost, request.requestId, request.lane, 'rebuild', fraction);
          },
          { recordLastGood: request.lane !== 'preview' },
        ),
      };
    case 'tessellate':
      return {
        kind: 'result',
        requestId: request.requestId,
        op: 'tessellate',
        payload: runTessellate(session, request.payload),
      };
    case 'tessellateBatch':
      return {
        kind: 'result',
        requestId: request.requestId,
        op: 'tessellateBatch',
        payload: runTessellateBatch(session, request.payload),
      };
    case 'importStep':
    case 'importIges':
    case 'exportStep':
    case 'exportMesh':
    case 'measureElement':
      return executeIoOrMeasureOp(request);
  }
}

let pendingPost: PostFn = () => undefined;

function readFiniteHeapBytes(getWasmHeapBytes?: () => number | undefined): number | undefined {
  const heapBytes = getWasmHeapBytes?.();
  return heapBytes !== undefined && Number.isFinite(heapBytes) && heapBytes >= 0
    ? heapBytes
    : undefined;
}

/** Handles one kernel request or cancel message inside the OCCT worker. */
export async function dispatchKernelMessage(
  message: KernelWorkerRequestMessage,
  post: PostFn,
  ensureInit: () => Promise<void>,
  getWasmHeapBytes?: () => number | undefined,
): Promise<void> {
  if (message.kind === 'cancel') {
    cancelKernelRequest(message.requestId);
    return;
  }
  pendingPost = post;
  try {
    await ensureInit();
    if (isCancelled(message.requestId)) {
      throw new KernelError('cancelled', 'Kernel request was cancelled.', undefined);
    }
    const result = await executeOp(message);
    if (isCancelled(message.requestId)) {
      throw new KernelError('cancelled', 'Kernel request was cancelled.', undefined);
    }
    const wasmHeapBytes = readFiniteHeapBytes(getWasmHeapBytes);
    const outgoing = wasmHeapBytes !== undefined ? { ...result, wasmHeapBytes } : result;
    post(outgoing, transferablesOf(outgoing));
  } catch (error) {
    const payload = isKernelError(error)
      ? error.toPayload()
      : new KernelError(
          'kernel-error',
          error instanceof Error ? error.message : String(error),
        ).toPayload();
    const wasmHeapBytes = readFiniteHeapBytes(getWasmHeapBytes);
    post(
      wasmHeapBytes !== undefined
        ? { kind: 'error', requestId: message.requestId, error: payload, wasmHeapBytes }
        : { kind: 'error', requestId: message.requestId, error: payload },
    );
  } finally {
    cancelledIds.delete(message.requestId);
  }
}
