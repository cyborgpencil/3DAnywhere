/// <reference types="node" />
// Perf harness, CPU fixtures (ARCHITECTURE.md section 19, step 1; run with `npm run perf:fixtures`).
// Measures what the main thread does for one scene rebuild (without the GPU upload), one pick and
// one box select, at 10k, 100k and 500k triangles. It records numbers only: no thresholds, no
// ratchet (the owner confirms numbers first). Results go to perf-results/fixtures.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import type { CameraState } from '@3da/core';
import {
  addWorldSolids,
  boxSelectWorldSolids,
  createRetainedImages,
  pickWorldSolid,
  type WorldImageQuad,
  type WorldSolidMesh,
} from '@3da/render';
import { PERF_TRIANGLE_COUNTS, makeSphereMesh } from './meshFixture';

const VIEWPORT = { width: 1280, height: 720 } as const;
const CAMERA: CameraState = {
  position: { x: 0, y: -260, z: 120 },
  target: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 0, z: 1 },
  projection: 'perspective',
  zoom: 1,
};
const ALL = { body: true, face: true, edge: false } as const;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function timeMs(runs: number, work: () => void): number {
  work(); // warm-up, not recorded
  const samples: number[] = [];
  for (let i = 0; i < runs; i += 1) {
    const start = performance.now();
    work();
    samples.push(performance.now() - start);
  }
  return Math.round(median(samples) * 100) / 100;
}

function solidOf(triangles: number): WorldSolidMesh {
  const mesh = makeSphereMesh(triangles);
  return { handleId: 'perf', featureId: null, mesh };
}

describe('perf fixtures (numbers only)', () => {
  it('records scene rebuild, pick and box-select cost', () => {
    HTMLCanvasElement.prototype.getContext = (): null => null; // jsdom has no 2D canvas
    const rows = PERF_TRIANGLE_COUNTS.map((target) => {
      const solid = solidOf(target);
      const runs = target >= 500_000 ? 2 : 5;
      return {
        triangles: solid.mesh.triangleCount,
        sceneRebuildCpuMs: timeMs(runs, () => {
          addWorldSolids(new Scene(), [solid]);
        }),
        pickMs: timeMs(runs, () => {
          pickWorldSolid({
            camera: CAMERA,
            viewport: VIEWPORT,
            pointerPx: { x: 640, y: 360 },
            solids: [solid],
            filters: ALL,
          });
        }),
        boxSelectMs: timeMs(runs, () => {
          boxSelectWorldSolids({
            camera: CAMERA,
            viewport: VIEWPORT,
            box: { x1: 0, y1: 0, x2: 1280, y2: 720 },
            solids: [solid],
            filters: ALL,
          });
        }),
      };
    });
    mkdirSync('perf-results', { recursive: true });
    writeFileSync(
      'perf-results/fixtures.json',
      `${JSON.stringify({ note: 'CPU only, no GPU upload; numbers are recorded, not enforced', rows }, null, 2)}\n`,
    );
    for (const row of rows) {
      process.stdout.write(`perf ${JSON.stringify(row)}\n`);
      expect(row.sceneRebuildCpuMs).toBeGreaterThan(0);
    }

    // 10 large (4096x4096) reference images retained update + opacity update + dispose
    const largeQuads: WorldImageQuad[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `img-${String(idx)}`,
      sourceKey: `img-${String(idx)}:v1`,
      bitmap: { width: 4096, height: 4096 } as unknown as ImageBitmap,
      widthMm: 400,
      heightMm: 400,
      originMm: { x: idx * 10, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      rotationDeg: 0,
      opacity: 0.6,
      locked: false,
    }));
    const imageLayer = createRetainedImages(new Scene());
    const imageCreateMs = timeMs(3, () => {
      imageLayer.update([]);
      imageLayer.update(largeQuads);
    });
    const imageOpacityMs = timeMs(5, () => {
      imageLayer.update(largeQuads.map((q) => ({ ...q, opacity: 0.4 })));
    });
    imageLayer.dispose();
    process.stdout.write(
      `perf-images ${JSON.stringify({ count: 10, maxSidePx: 4096, imageCreateMs, imageOpacityMs })}\n`,
    );
  });
});
