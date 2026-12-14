/// <reference types="node" />
// Perf harness, CPU fixtures (ARCHITECTURE.md section 19, step 1; run with `npm run perf:fixtures`).
// Measures what the main thread does for one scene rebuild (without the GPU upload), one pick and
// one box select, at 10k, 100k and 500k triangles. It records numbers only: no thresholds, no
// ratchet (the owner confirms numbers first). Results go to perf-results/fixtures.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { Group, Scene, type Mesh } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { CameraState, EdgeRef, NodeId, SketchEntity, SketchNode } from '@3da/core';
import {
  addWorldSolids,
  boxSelectWorldSolids,
  createDisplayScene,
  createIdentityMat4,
  createRetainedImages,
  createRetainedSolids,
  pickWorldSolid,
  writeRotationZMat4,
  type WorldImageQuad,
  type WorldSolidMesh,
} from '@3da/render';
import {
  planProjectionSync,
  type ProjectBody,
} from '../../packages/features/sketch-on-face/src/projectEdges';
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

type TimingStats = {
  readonly samples: number;
  readonly medianMs: number;
  readonly p95Ms: number;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

function percentile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[index] ?? 0;
}

function timeStats(runs: number, work: () => void): TimingStats {
  work(); // warm-up, not recorded
  const samples: number[] = [];
  for (let i = 0; i < runs; i += 1) {
    const start = performance.now();
    work();
    samples.push(performance.now() - start);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    samples: sorted.length,
    medianMs: round2(percentile(sorted, 0.5)),
    p95Ms: round2(percentile(sorted, 0.95)),
  };
}

function solidOf(triangles: number): WorldSolidMesh {
  const mesh = makeSphereMesh(triangles);
  return { handleId: 'perf', featureId: null, mesh };
}

function makeLinkedProjectionFixture(count: number): {
  readonly sketch: SketchNode;
  readonly body: ProjectBody;
} {
  const entities: Record<NodeId, SketchEntity> = {};
  const edgePositions = new Float32Array(count * 6);
  const edgeGroups: { start: number; count: number; edgeId: number; ref: EdgeRef }[] = [];
  for (let i = 0; i < count; i += 1) {
    const ref: EdgeRef = { featureId: 'ex1', roleA: 'cap:end', roleB: `side:e-${String(i)}` };
    const y = i * 2;
    const p0: NodeId = `p0-${String(i)}`;
    const p1: NodeId = `p1-${String(i)}`;
    const lId: NodeId = `l-${String(i)}`;
    entities[p0] = {
      id: p0,
      kind: 'point',
      xMm: 0,
      yMm: y,
      construction: false,
      reference: true,
      projectedFrom: { ref },
    };
    entities[p1] = {
      id: p1,
      kind: 'point',
      xMm: 10,
      yMm: y,
      construction: false,
      reference: true,
      projectedFrom: { ref },
    };
    entities[lId] = {
      id: lId,
      kind: 'line',
      startPointId: p0,
      endPointId: p1,
      construction: false,
      reference: true,
      projectedFrom: { ref },
    };
    const base = i * 6;
    edgePositions[base] = 2;
    edgePositions[base + 1] = y;
    edgePositions[base + 2] = 0;
    edgePositions[base + 3] = 12;
    edgePositions[base + 4] = y;
    edgePositions[base + 5] = 0;
    edgeGroups.push({ start: i * 2, count: 2, edgeId: i + 1, ref });
  }
  const sketch = {
    id: 'sk-perf',
    kind: 'sketch',
    name: 'Sketch Perf',
    planeId: 'xy',
    entities,
    dimensions: {},
    constraints: {},
  } as unknown as SketchNode;
  const body: ProjectBody = {
    handleId: 'b-perf',
    featureId: 'ex1',
    mesh: {
      positionsMm: new Float32Array(0),
      indices: new Uint32Array(0),
      triangleCount: 0,
      edgePositionsMm: edgePositions,
      edgeGroups,
    },
  };
  return { sketch, body };
}

const XY_PLANE = {
  originMm: { x: 0, y: 0, z: 0 },
  normal: { x: 0, y: 0, z: 1 },
  xAxis: { x: 1, y: 0, z: 0 },
} as const;

describe('perf fixtures (numbers only)', () => {
  it('records scene rebuild, pick and box-select cost', () => {
    HTMLCanvasElement.prototype.getContext = (): null => null; // jsdom has no 2D canvas
    const rows = PERF_TRIANGLE_COUNTS.map((target) => {
      const solid = solidOf(target);
      const runs = target >= 500_000 ? 3 : 7;
      const rebuild = timeStats(runs, () => {
        addWorldSolids(new Scene(), [solid]);
      });
      const pick = timeStats(runs, () => {
        pickWorldSolid({
          camera: CAMERA,
          viewport: VIEWPORT,
          pointerPx: { x: 640, y: 360 },
          solids: [solid],
          filters: ALL,
        });
      });
      const boxSelect = timeStats(runs, () => {
        boxSelectWorldSolids({
          camera: CAMERA,
          viewport: VIEWPORT,
          box: { x1: 0, y1: 0, x2: 1280, y2: 720 },
          solids: [solid],
          filters: ALL,
        });
      });
      return {
        triangles: solid.mesh.triangleCount,
        samples: runs,
        sceneRebuildCpuMs: rebuild.medianMs,
        sceneRebuildCpuP95Ms: rebuild.p95Ms,
        pickMs: pick.medianMs,
        pickP95Ms: pick.p95Ms,
        boxSelectMs: boxSelect.medianMs,
        boxSelectP95Ms: boxSelect.p95Ms,
      };
    });
    const syncFixture = makeLinkedProjectionFixture(200);
    const projectionSync = timeStats(7, () => {
      planProjectionSync(syncFixture.sketch, [syncFixture.body], XY_PLANE);
    });
    const projectionSync200Ms = projectionSync.medianMs;
    const projectionSync200P95Ms = projectionSync.p95Ms;
    const perfLayer = new Group();
    const perfSolids = createRetainedSolids(perfLayer, () => undefined);
    const perfSolid = solidOf(10_000);
    perfSolids.update({ solids: [perfSolid], selected: [], hovered: [] });
    const perfRoot = perfLayer.children[1] as Group;
    const perfGeom = (perfRoot.children[0] as Mesh).geometry;
    const disposeSpy = vi.spyOn(perfGeom, 'dispose');
    const ds = createDisplayScene();
    ds.syncBodies([{ id: perfSolid.handleId, meshRef: perfSolid.mesh }]);
    const mat = createIdentityMat4();
    const displaySceneTicks = timeStats(5, () => {
      for (let tick = 1; tick <= 100; tick += 1) {
        writeRotationZMat4(mat, tick * 0.05, tick, 0, 0);
        ds.setBodyTransform(perfSolid.handleId, mat);
        perfSolids.applyDisplayScene(ds);
      }
    });
    const displayScene100TicksMs = displaySceneTicks.medianMs;
    const displayScene100TicksP95Ms = displaySceneTicks.p95Ms;
    expect(disposeSpy).not.toHaveBeenCalled();
    expect((perfRoot.children[0] as Mesh).geometry).toBe(perfGeom);
    perfSolids.dispose();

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
    const imageCreate = timeStats(3, () => {
      imageLayer.update([]);
      imageLayer.update(largeQuads);
    });
    const imageOpacity = timeStats(5, () => {
      imageLayer.update(largeQuads.map((q) => ({ ...q, opacity: 0.4 })));
    });
    imageLayer.dispose();
    const images = {
      count: 10,
      maxSidePx: 4096,
      createMedianMs: imageCreate.medianMs,
      createP95Ms: imageCreate.p95Ms,
      opacityMedianMs: imageOpacity.medianMs,
      opacityP95Ms: imageOpacity.p95Ms,
    };

    mkdirSync('perf-results', { recursive: true });
    writeFileSync(
      'perf-results/fixtures.json',
      `${JSON.stringify(
        {
          note: 'CPU only, no GPU upload; numbers are recorded, not enforced',
          rows,
          projectionSync200Ms,
          projectionSync200P95Ms,
          displayScene100TicksMs,
          displayScene100TicksP95Ms,
          images,
        },
        null,
        2,
      )}\n`,
    );
    for (const row of rows) {
      process.stdout.write(`perf ${JSON.stringify(row)}\n`);
      expect(row.sceneRebuildCpuMs).toBeGreaterThan(0);
    }
    process.stdout.write(
      `perf-display-scene ${JSON.stringify({ displayScene100TicksMs, displayScene100TicksP95Ms })}\n`,
    );
    process.stdout.write(`perf-images ${JSON.stringify(images)}\n`);
    process.stdout.write(
      `perf ${JSON.stringify({ projectionSync200Ms, projectionSync200P95Ms })}\n`,
    );
    expect(projectionSync200Ms).toBeGreaterThan(0);
  });
});
