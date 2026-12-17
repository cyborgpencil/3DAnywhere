import { describe, expect, it } from 'vitest';
import { detectMarkers } from './detector';
import type { RasterMarker } from './testRaster';
import { cornersThrough, renderMarkers } from './testRaster';
import type { Point2 } from './types';
import { mulberry32 } from './util';

type Quad4 = [Point2, Point2, Point2, Point2];

function expectCorners(got: readonly Point2[], want: readonly Point2[], tol: number): void {
  expect(got).toHaveLength(4);
  for (let i = 0; i < 4; i += 1) {
    const g = got[i];
    const w = want[i];
    expect(Math.hypot((g?.x ?? 1e9) - (w?.x ?? 0), (g?.y ?? 1e9) - (w?.y ?? 0))).toBeLessThan(tol);
  }
}

function square(x: number, y: number, s: number, turns = 0): Quad4 {
  const base: Quad4 = [
    { x, y },
    { x: x + s, y },
    { x: x + s, y: y + s },
    { x, y: y + s },
  ];
  const [a, b, c, d] = base;
  const all = [a, b, c, d];
  const pick = (i: number): Point2 => all[(i + turns) % 4] ?? a;
  return [pick(0), pick(1), pick(2), pick(3)];
}

describe('detectMarkers', () => {
  it('finds an upright marker with accurate corners', () => {
    const corners = square(100.3, 90.6, 120);
    const img = renderMarkers({ width: 640, height: 480, markers: [{ id: 5, corners }] });
    const found = detectMarkers(img);
    expect(found.map((m) => m.id)).toEqual([5]);
    expectCorners(found[0]?.corners ?? [], corners, 0.6);
  });

  it('finds all 16 ids at once, each tilted differently', () => {
    const markers: RasterMarker[] = [];
    for (let id = 0; id < 16; id += 1) {
      const cx = 80 + (id % 4) * 150;
      const cy = 65 + Math.floor(id / 4) * 115;
      const a = (id * 23 * Math.PI) / 180;
      const map = (p: Point2): Point2 => ({
        x: cx + ((p.x - 3) * Math.cos(a) - (p.y - 3) * Math.sin(a)) * 12,
        y: cy + ((p.x - 3) * Math.sin(a) + (p.y - 3) * Math.cos(a)) * 12,
      });
      markers.push({ id, corners: cornersThrough(map) });
    }
    const found = detectMarkers(renderMarkers({ width: 640, height: 480, markers }));
    expect(found.map((m) => m.id)).toEqual(Array.from({ length: 16 }, (_, i) => i));
    for (const m of found) {
      expectCorners(m.corners, markers[m.id]?.corners ?? [], 1.0);
    }
  });

  it('handles perspective, all four orientations, noise and a lighting gradient', () => {
    for (let turns = 0; turns < 4; turns += 1) {
      const quad: Quad4 = [
        { x: 200, y: 120 },
        { x: 430, y: 150 },
        { x: 405, y: 350 },
        { x: 175, y: 300 },
      ];
      const [a, b, c, d] = quad;
      const all = [a, b, c, d];
      const rot = (i: number): Point2 => all[(i + turns) % 4] ?? a;
      const corners: Quad4 = [rot(0), rot(1), rot(2), rot(3)];
      const img = renderMarkers({
        width: 640,
        height: 480,
        markers: [{ id: 11, corners }],
        noiseSigma: 2.5,
        gradient: 0.35,
        seed: 10 + turns,
      });
      const found = detectMarkers(img);
      expect(found.map((m) => m.id)).toEqual([11]);
      expectCorners(found[0]?.corners ?? [], corners, 1.5);
    }
  });

  it('respects minSidePx', () => {
    const img = renderMarkers({
      width: 640,
      height: 480,
      markers: [{ id: 2, corners: square(100, 100, 30) }],
    });
    expect(detectMarkers(img).map((m) => m.id)).toEqual([2]);
    expect(detectMarkers(img, { minSidePx: 60 })).toEqual([]);
  });

  it('returns [] for images without markers and never throws', () => {
    expect(detectMarkers(renderMarkers({ width: 640, height: 480, markers: [] }))).toEqual([]);
    const rnd = mulberry32(3);
    const noise = new Uint8Array(640 * 480);
    for (let i = 0; i < noise.length; i += 1) {
      noise[i] = Math.floor(rnd() * 256);
    }
    expect(detectMarkers({ width: 640, height: 480, data: noise })).toEqual([]);
    const blobs = renderMarkers({ width: 640, height: 480, markers: [], noiseSigma: 6 });
    for (let y = 100; y < 220; y += 1) {
      for (let x = 100; x < 220; x += 1) {
        (blobs.data as Uint8Array)[y * 640 + x] = 20;
      }
    }
    expect(detectMarkers(blobs)).toEqual([]);
    expect(detectMarkers({ width: 4, height: 4, data: new Uint8Array(16) })).toEqual([]);
    expect(detectMarkers({ width: 100, height: 100, data: new Uint8Array(5) })).toEqual([]);
  });
});
