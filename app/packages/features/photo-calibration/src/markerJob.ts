import { detectMarkers } from './detector';
import type { MarkerRequest, MarkerResponse } from './markerProtocol';
import type { DetectedMarker, GrayImage } from './types';

type Pending = {
  readonly img: GrayImage;
  readonly opts: { minSidePx?: number } | undefined;
  readonly resolve: (markers: DetectedMarker[]) => void;
  readonly reject: (error: Error) => void;
};

let worker: Worker | null | undefined;
let nextId = 1;
const pending = new Map<number, Pending>();

function runInline(p: Pending): void {
  try {
    p.resolve(detectMarkers(p.img, p.opts));
  } catch (e) {
    p.reject(e instanceof Error ? e : new Error('marker detection failed'));
  }
}

function failWorker(): void {
  worker?.terminate();
  worker = null;
  const waiting = [...pending.values()];
  pending.clear();
  for (const p of waiting) {
    runInline(p);
  }
}

function getWorker(): Worker | null {
  if (worker !== undefined) {
    return worker;
  }
  if (typeof Worker === 'undefined') {
    worker = null;
    return null;
  }
  try {
    const w = new Worker(new URL('./markerWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (event: MessageEvent<MarkerResponse>) => {
      const reply = event.data;
      const p = pending.get(reply.id);
      if (p === undefined) {
        return;
      }
      pending.delete(reply.id);
      if ('error' in reply) {
        p.reject(new Error(reply.error));
      } else {
        p.resolve(reply.markers);
      }
    };
    w.onerror = failWorker;
    worker = w;
  } catch {
    worker = null;
  }
  return worker;
}

/**
 * Detects fiducial markers in a lazily created module worker (the gray bytes are copied, then transferred,
 * so `img` stays usable). Falls back to inline `detectMarkers` when workers are unavailable or fail.
 */
export function detectMarkersAsync(
  img: GrayImage,
  opts?: { minSidePx?: number },
): Promise<DetectedMarker[]> {
  return new Promise<DetectedMarker[]>((resolve, reject) => {
    const entry: Pending = { img, opts, resolve, reject };
    const w = getWorker();
    if (w === null) {
      runInline(entry);
      return;
    }
    const id = nextId++;
    const copy = new Uint8Array(img.data.length);
    copy.set(img.data);
    const msg: MarkerRequest = {
      id,
      width: img.width,
      height: img.height,
      gray: copy.buffer,
      ...(opts?.minSidePx === undefined ? {} : { minSidePx: opts.minSidePx }),
    };
    pending.set(id, entry);
    try {
      w.postMessage(msg, [copy.buffer]);
    } catch {
      pending.delete(id);
      runInline(entry);
    }
  });
}

/** Terminates the marker worker (if any); the next call creates a new one. */
export function disposeMarkerWorker(): void {
  failWorker();
  worker = undefined;
}
