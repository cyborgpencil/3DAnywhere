import { detectMarkers } from './detector';
import type { DetectedMarker } from './types';

/** Message posted to the marker worker. `gray` holds `width * height` bytes and is transferred. */
export type MarkerRequest = {
  readonly id: number;
  readonly width: number;
  readonly height: number;
  readonly gray: ArrayBuffer;
  readonly minSidePx?: number;
};

/** Worker reply: the detected markers, or an error message. */
export type MarkerResponse =
  | { readonly id: number; readonly markers: DetectedMarker[] }
  | { readonly id: number; readonly error: string };

/** Pure request handler shared by the worker and tests. Never throws. */
export function handleMarkerRequest(msg: MarkerRequest): MarkerResponse {
  try {
    const data = new Uint8Array(msg.gray);
    const markers = detectMarkers(
      { width: msg.width, height: msg.height, data },
      msg.minSidePx === undefined ? undefined : { minSidePx: msg.minSidePx },
    );
    return { id: msg.id, markers };
  } catch (e) {
    return { id: msg.id, error: e instanceof Error ? e.message : 'marker detection failed' };
  }
}
