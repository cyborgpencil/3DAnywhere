import { handleMarkerRequest } from './markerProtocol';
import type { MarkerRequest, MarkerResponse } from './markerProtocol';

type WorkerScope = {
  onmessage: ((event: { readonly data: MarkerRequest }) => void) | null;
  postMessage: (message: MarkerResponse) => void;
};

const workerSelf = self as unknown as WorkerScope;

/** Module worker: detects fiducial markers off the main thread (see `markerJob.ts`). */
workerSelf.onmessage = (event) => {
  workerSelf.postMessage(handleMarkerRequest(event.data));
};
