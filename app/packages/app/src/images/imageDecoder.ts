import type { ImageMime } from '@3da/core';

export type DecodedImageResult = {
  readonly bitmap: ImageBitmap | null;
  readonly objectUrl?: string | undefined;
};

type WorkerResult =
  | {
      readonly reqId: number;
      readonly ok: true;
      readonly bitmap: ImageBitmap;
      readonly pixelWidth: number;
      readonly pixelHeight: number;
    }
  | {
      readonly reqId: number;
      readonly ok: false;
      readonly error: string;
    };

type Pending = {
  readonly resolve: (bitmap: ImageBitmap) => void;
  readonly reject: (error: Error) => void;
};

let decodeWorker: Worker | null = null;
let nextReqId = 1;
const pendingRequests = new Map<number, Pending>();

function getDecodeWorker(): Worker | null {
  if (typeof Worker !== 'function') {
    return null;
  }
  if (decodeWorker) {
    return decodeWorker;
  }
  const worker = new Worker(new URL('./imageDecode.worker.ts', import.meta.url), {
    type: 'module',
  });
  worker.addEventListener('message', (event: MessageEvent<WorkerResult>) => {
    const data = event.data;
    const entry = pendingRequests.get(data.reqId);
    if (!entry) return;
    pendingRequests.delete(data.reqId);
    if (data.ok) entry.resolve(data.bitmap);
    else entry.reject(new Error(data.error));
  });
  worker.addEventListener('error', (event) => {
    const err = new Error(event.message || 'Image decode worker failed.');
    for (const entry of pendingRequests.values()) {
      entry.reject(err);
    }
    pendingRequests.clear();
    decodeWorker = null;
  });
  decodeWorker = worker;
  return worker;
}

function decodeInWorker(worker: Worker, bytes: Uint8Array, mime: ImageMime): Promise<ImageBitmap> {
  const reqId = nextReqId;
  nextReqId += 1;
  const buffer = bytes.slice().buffer;
  return new Promise<ImageBitmap>((resolve, reject) => {
    pendingRequests.set(reqId, { resolve, reject });
    worker.postMessage({ reqId, bytes: buffer, mime }, [buffer]);
  });
}

function createBlobUrl(bytes: Uint8Array, mime: ImageMime): string | undefined {
  if (
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function' ||
    typeof Blob !== 'function'
  ) {
    return undefined;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return URL.createObjectURL(new Blob([copy], { type: mime }));
}

/**
 * Decodes raster bytes off the main thread in `imageDecode.worker.ts` (transferring back a
 * texture-capped `ImageBitmap`), falling back safely in Node/jsdom test environments.
 */
export async function decodeImageOffThread(
  bytes: Uint8Array,
  mime: ImageMime,
): Promise<DecodedImageResult> {
  const objectUrl = createBlobUrl(bytes, mime);
  const worker = getDecodeWorker();
  if (worker) {
    try {
      const bitmap = await decodeInWorker(worker, bytes, mime);
      return { bitmap, objectUrl };
    } catch (error) {
      if (objectUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
      throw error;
    }
  }
  if (typeof createImageBitmap === 'function' && typeof Blob === 'function') {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const bitmap = await createImageBitmap(new Blob([copy], { type: mime }));
    return { bitmap, objectUrl };
  }
  return { bitmap: null, objectUrl };
}
