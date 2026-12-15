import { BufferAttribute, BufferGeometry } from 'three';
import { MeshBVH, type SerializedBVH } from 'three-mesh-bvh';

export type BvhWorkerRequest = {
  readonly id: number;
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
};

export type BvhWorkerResponse =
  | { readonly id: number; readonly ok: true; readonly serialized: SerializedBVH }
  | { readonly id: number; readonly ok: false; readonly error: string };

type BvhWorkerGlobalScope = {
  onmessage: ((event: MessageEvent<BvhWorkerRequest>) => void) | null;
  postMessage: (message: BvhWorkerResponse, transfer?: Transferable[]) => void;
};

const workerScope = self as unknown as BvhWorkerGlobalScope;

function collectTransferables(serialized: SerializedBVH): Transferable[] {
  const candidates: ArrayBufferLike[] = [...serialized.roots];
  if (serialized.index) candidates.push(serialized.index.buffer);
  if (serialized.indirectBuffer) candidates.push(serialized.indirectBuffer.buffer);
  return candidates.filter(
    (buf): buf is ArrayBuffer =>
      typeof SharedArrayBuffer === 'undefined' || !(buf instanceof SharedArrayBuffer),
  );
}

workerScope.onmessage = (event: MessageEvent<BvhWorkerRequest>): void => {
  const { id, positions, indices } = event.data;
  try {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setIndex(new BufferAttribute(indices, 1));
    const bvh = new MeshBVH(geometry, { indirect: true });
    const serialized = MeshBVH.serialize(bvh, { cloneBuffers: false });
    const transfers = collectTransferables(serialized);
    workerScope.postMessage({ id, ok: true, serialized }, transfers);
  } catch (err: unknown) {
    workerScope.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
