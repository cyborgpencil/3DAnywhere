import { describe, expect, it } from 'vitest';
import { detectMarkersAsync, disposeMarkerWorker } from './markerJob';
import { handleMarkerRequest } from './markerProtocol';
import { renderMarkers } from './testRaster';

const IMG = renderMarkers({
  width: 400,
  height: 300,
  markers: [
    {
      id: 7,
      corners: [
        { x: 100, y: 80 },
        { x: 220, y: 80 },
        { x: 220, y: 200 },
        { x: 100, y: 200 },
      ],
    },
  ],
});

describe('detectMarkersAsync (inline fallback)', () => {
  it('runs without a Worker and leaves the image untouched', async () => {
    expect(typeof Worker).toBe('undefined');
    const before = Array.from(IMG.data.slice(0, 64));
    const found = await detectMarkersAsync(IMG);
    expect(found.map((m) => m.id)).toEqual([7]);
    expect(Array.from(IMG.data.slice(0, 64))).toEqual(before);
    expect(await detectMarkersAsync(IMG, { minSidePx: 500 })).toEqual([]);
    disposeMarkerWorker();
  });
});

describe('handleMarkerRequest', () => {
  it('answers with markers keyed by request id', () => {
    const gray = new Uint8Array(IMG.data).buffer;
    const reply = handleMarkerRequest({ id: 41, width: 400, height: 300, gray });
    expect('markers' in reply && reply.id === 41 && reply.markers.map((m) => m.id)).toEqual([7]);
  });

  it('honours minSidePx and survives a short buffer', () => {
    const gray = new Uint8Array(IMG.data).buffer;
    const big = handleMarkerRequest({ id: 1, width: 400, height: 300, gray, minSidePx: 300 });
    expect('markers' in big && big.markers).toEqual([]);
    const short = handleMarkerRequest({ id: 2, width: 400, height: 300, gray: new ArrayBuffer(4) });
    expect(short.id).toBe(2);
    expect('markers' in short && short.markers).toEqual([]);
  });
});
