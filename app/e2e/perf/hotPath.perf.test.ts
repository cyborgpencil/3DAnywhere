/// <reference types="node" />
// Hot-path ranking for the Wasm upgrade (npm run perf:hotpaths).
// CPU work on this machine: CAM stock sim over 200k triangles, scan decimate and reconstruct,
// feature-edge build, and a blocked sketch drag. Software WebGL is not part of this ranking.
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  BufferGeometry,
  EdgesGeometry,
  Float32BufferAttribute,
  Uint32BufferAttribute,
} from 'three';
import { describe, expect, it } from 'vitest';
import type { SketchConstraint, SketchDimension, SketchEntity, Vec2Mm } from '@3da/core';
import { initPlanegcsSolver, type PlanegcsSketchSolver, type SketchSolveInput } from '@3da/sketch';
import {
  DEFAULT_CAM_TOOLS,
  type IndexedMeshData,
} from '../../packages/features/cam-mode/src/camDefaults';
import { simulateStockRemoval } from '../../packages/features/cam-mode/src/stockSim';
import { voxelDecimatePoints } from '../../packages/features/scan-mode/src/scanDecimate';
import { reconstructSurface } from '../../packages/features/scan-mode/src/scanReconstruct';
import { makeSphereMesh } from './meshFixture';

const CAM_TRIANGLES = 240_000;
const SCAN_POINTS = 200_000;
const RECONSTRUCT_POINTS = 6_000;
const SAMPLES = 3;

type HotPathRow = {
  readonly id: string;
  readonly group: 'cam' | 'scan' | 'edges' | 'blocked-drag';
  readonly medianMs: number;
  readonly p95Ms: number;
  readonly samples: number;
  readonly detail: string;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

function percentile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[index] ?? 0;
}

function timeSamples(samples: number, work: () => void): { medianMs: number; p95Ms: number } {
  work();
  const values: number[] = [];
  for (let i = 0; i < samples; i += 1) {
    const start = performance.now();
    work();
    values.push(performance.now() - start);
  }
  const sorted = [...values].sort((a, b) => a - b);
  return { medianMs: round2(percentile(sorted, 0.5)), p95Ms: round2(percentile(sorted, 0.95)) };
}

function seededUnit(index: number): number {
  const value = Math.imul(index + 1, 1664525) + 1013904223;
  return (value >>> 0) / 4294967296;
}

function pointCloud(count: number, span: number): Float32Array {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const theta = seededUnit(i) * Math.PI * 2;
    const phi = Math.acos(2 * seededUnit(i + count) - 1);
    const radius = span * (0.35 + 0.65 * seededUnit(i + count * 2));
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = radius * Math.cos(phi);
  }
  return positions;
}

function gridSketch(rows: number, cols: number): { input: SketchSolveInput; entityCount: number } {
  const entities: Record<string, SketchEntity> = {};
  const constraints: Record<string, SketchConstraint> = {};
  const dimensions: Record<string, SketchDimension> = {};
  const cellW = 20;
  const cellH = 15;
  for (let r = 0; r <= rows; r += 1) {
    for (let c = 0; c <= cols; c += 1) {
      const id = `p_${String(r)}_${String(c)}`;
      entities[id] = { id, kind: 'point', xMm: c * cellW, yMm: r * cellH, construction: false };
    }
  }
  for (let r = 0; r <= rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const id = `h_${String(r)}_${String(c)}`;
      entities[id] = {
        id,
        kind: 'line',
        startPointId: `p_${String(r)}_${String(c)}`,
        endPointId: `p_${String(r)}_${String(c + 1)}`,
        construction: false,
      };
      const cid = `ch_${String(r)}_${String(c)}`;
      constraints[cid] = { id: cid, kind: 'horizontal', entityIds: [id] };
    }
  }
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c <= cols; c += 1) {
      const id = `v_${String(r)}_${String(c)}`;
      entities[id] = {
        id,
        kind: 'line',
        startPointId: `p_${String(r)}_${String(c)}`,
        endPointId: `p_${String(r + 1)}_${String(c)}`,
        construction: false,
      };
      const cid = `cv_${String(r)}_${String(c)}`;
      constraints[cid] = { id: cid, kind: 'vertical', entityIds: [id] };
    }
  }
  constraints.cf_origin = { id: 'cf_origin', kind: 'fix', entityIds: ['p_0_0'] };
  dimensions.d_w0 = {
    id: 'd_w0',
    kind: 'length',
    entityIds: ['h_0_0'],
    value: cellW,
    locked: true,
    reference: false,
    labelOffsetMm: { x: 0, y: 0 },
  };
  if (rows >= 2) {
    dimensions.d_h0 = {
      id: 'd_h0',
      kind: 'length',
      entityIds: ['v_0_0'],
      value: cellH,
      locked: true,
      reference: false,
      labelOffsetMm: { x: 0, y: 0 },
    };
  }
  const target: Vec2Mm = { x: cellW + 5, y: cellH };
  const input: SketchSolveInput = {
    entities,
    constraints,
    dimensions,
    dragTarget: { pointId: 'p_1_1', targetMm: target },
  };
  return { input, entityCount: Object.keys(entities).length };
}

describe('wasm hot-path ranking (numbers only)', () => {
  it('ranks CAM, scan, edges and blocked-drag by measured time', async () => {
    const rows: HotPathRow[] = [];

    const sphere = makeSphereMesh(CAM_TRIANGLES);
    expect(sphere.triangleCount).toBeGreaterThan(200_000);
    const camMesh: IndexedMeshData = { positions: sphere.positionsMm, indices: sphere.indices };
    const tool = DEFAULT_CAM_TOOLS[0];
    if (tool === undefined) throw new Error('CAM tool list is empty');
    const cam = timeSamples(SAMPLES, () => {
      const result = simulateStockRemoval({
        stock: {
          min: { x: -70, y: -70, z: -70 },
          max: { x: 70, y: 70, z: 70 },
          wcsOriginMm: { x: 0, y: 0, z: 70 },
        },
        meshes: [camMesh],
        tool,
        segments: [
          {
            start: { x: -40, y: -20, z: 55 },
            end: { x: 40, y: -20, z: 30 },
            kind: 'feed',
          },
          {
            start: { x: 40, y: -20, z: 30 },
            end: { x: 40, y: 20, z: 30 },
            kind: 'feed',
          },
        ],
        progress01: 1,
        gridSize: 32,
      });
      expect(result.stepsSimulated).toBe(2);
    });
    rows.push({
      id: 'cam-stock-sim',
      group: 'cam',
      ...cam,
      samples: SAMPLES,
      detail: `${String(sphere.triangleCount)} triangles, 32x32 heightfield, 2 feed moves`,
    });

    const cloud = pointCloud(SCAN_POINTS, 80);
    const decimate = timeSamples(SAMPLES, () => {
      const out = voxelDecimatePoints(cloud, undefined, undefined, 20_000);
      expect(out.positions.length).toBeGreaterThan(0);
    });
    rows.push({
      id: 'scan-voxel-decimate',
      group: 'scan',
      ...decimate,
      samples: SAMPLES,
      detail: `${String(SCAN_POINTS)} points down to about 20k`,
    });

    const reconstructCloud = pointCloud(RECONSTRUCT_POINTS, 80);
    const reconstruct = timeSamples(1, () => {
      const out = reconstructSurface(reconstructCloud, undefined, undefined, undefined, {
        method: 'sdf',
        targetFaces: 0,
        depth: 4,
      });
      expect(out.positions.length).toBeGreaterThan(0);
    });
    rows.push({
      id: 'scan-reconstruct-sdf',
      group: 'scan',
      ...reconstruct,
      samples: 1,
      detail: `${String(RECONSTRUCT_POINTS)} points, depth 4, no face cap`,
    });

    const edgeMesh = makeSphereMesh(210_000);
    let edgeVerts = 0;
    const edges = timeSamples(SAMPLES, () => {
      const geom = new BufferGeometry();
      geom.setAttribute('position', new Float32BufferAttribute(edgeMesh.positionsMm, 3));
      geom.setIndex(new Uint32BufferAttribute(edgeMesh.indices, 1));
      const lines = new EdgesGeometry(geom, 30);
      edgeVerts = lines.getAttribute('position').count;
      lines.dispose();
      geom.dispose();
    });
    rows.push({
      id: 'edges-geometry',
      group: 'edges',
      ...edges,
      samples: SAMPLES,
      detail: `${String(edgeMesh.triangleCount)} triangles, EdgesGeometry at 30 degrees, ${String(edgeVerts)} edge vertices`,
    });

    const prepared = new Float32Array([0, 0, 0, 10, 0, 0, 10, 0, 0, 10, 10, 0]);
    const indexed = timeSamples(SAMPLES, () => {
      const geom = new BufferGeometry();
      geom.setAttribute('position', new Float32BufferAttribute(prepared, 3));
      expect(geom.getAttribute('position').count).toBe(4);
      geom.dispose();
    });
    rows.push({
      id: 'edges-indexed',
      group: 'edges',
      ...indexed,
      samples: SAMPLES,
      detail: '4 prepared edge vertices, no triangle walk',
    });

    const solver: PlanegcsSketchSolver = await initPlanegcsSolver({ useDefaultLocateFile: true });
    try {
      for (const spec of [
        { id: 'blocked-drag-100', rows: 5, cols: 5 },
        { id: 'blocked-drag-249', rows: 7, cols: 10 },
      ] as const) {
        const built = gridSketch(spec.rows, spec.cols);
        const timed = timeSamples(SAMPLES, () => {
          const solved = solver.solve(built.input);
          expect(solved.ok, `${solved.status} ${solved.error ?? ''}`).toBe(true);
          expect((solved.blockerIds ?? []).length).toBeGreaterThan(0);
        });
        rows.push({
          id: spec.id,
          group: 'blocked-drag',
          ...timed,
          samples: SAMPLES,
          detail: `${String(built.entityCount)} entities, exact blocked-drag search`,
        });
      }
    } finally {
      solver.dispose();
    }

    const ranked = [...rows].sort((a, b) => b.medianMs - a.medianMs);
    mkdirSync('perf-results', { recursive: true });
    writeFileSync(
      'perf-results/hot-paths.json',
      `${JSON.stringify(
        {
          note: 'CPU times on this cloud VM. Software WebGL is not in these numbers and they are not phone or desktop GPU data.',
          ranked,
        },
        null,
        2,
      )}\n`,
    );
    process.stdout.write(`hot-paths ${JSON.stringify(ranked)}\n`);
    expect(ranked[0]?.medianMs).toBeGreaterThan(0);
  }, 300_000);
});
