import {
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  getComponentNode,
} from '@3da/core';
import {
  layFlatForPrint,
  meshFromTessellation,
  parseStl,
  parseThreeMf,
  writeBinaryStl,
  writeThreeMf,
} from '@3da/io';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import { describe, expect, it } from 'vitest';
import {
  T_TRACK_INSERT_DEFINITION,
  buildParametricPlan,
  resolveDefinitionValues,
} from '../../../features/param-addon/src/index';
import { tessellateStoredShape } from '../../../kernel/src/occt-worker/solidIo';
import { runRebuild } from '../../../kernel/src/occt-worker/solidRebuild';
import {
  createSolidSession,
  disposeSolidSession,
} from '../../../kernel/src/occt-worker/solidSession';
import { prepareKernelInput } from '../model/modelEngineFeature';

function countOpenBoundaryEdges(positions: Float32Array, indices: Uint32Array): number {
  const vertexMap = new Map<string, number>();
  const remap = new Uint32Array(Math.floor(positions.length / 3));
  let nextId = 0;
  for (let i = 0; i < remap.length; i += 1) {
    const key = `${String(Math.round((positions[i * 3] ?? 0) * 1e3))},${String(
      Math.round((positions[i * 3 + 1] ?? 0) * 1e3),
    )},${String(Math.round((positions[i * 3 + 2] ?? 0) * 1e3))}`;
    let mapped = vertexMap.get(key);
    if (mapped === undefined) {
      mapped = nextId;
      nextId += 1;
      vertexMap.set(key, mapped);
    }
    remap[i] = mapped;
  }
  const edges = new Map<string, number>();
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = remap[indices[t] ?? 0] ?? 0;
    const b = remap[indices[t + 1] ?? 0] ?? 0;
    const c = remap[indices[t + 2] ?? 0] ?? 0;
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const k = u < v ? `${String(u)}|${String(v)}` : `${String(v)}|${String(u)}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  let open = 0;
  for (const count of edges.values()) {
    if (count !== 2) open += 1;
  }
  return open;
}

describe('Parametric T-Track Insert real-OCCT watertight solids & exports', () => {
  it('builds all 7 T-Track insert types (+ M8 proud boss variant) as watertight single solids and exports clean STL/3MF', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    try {
      const cases = [
        { label: 'insert-plate-80-m6', ov: {}, expectedYWidth: 13.5 },
        {
          label: 't-bolt-slider-m6',
          ov: { insertType: 't-bolt-slider', length: 24 },
          expectedYWidth: 13.5,
        },
        {
          label: 't-bolt-slider-m8',
          ov: { insertType: 't-bolt-slider', length: 28, fastenerSize: 'M8' },
          expectedYWidth: 13.5,
        },
        {
          label: 't-bolt-slider-m8-miter',
          ov: {
            profilePreset: 'miter-34',
            insertType: 't-bolt-slider',
            length: 32,
            fastenerSize: 'M8',
            nutPocket: true,
          },
        },
        { label: 'stop-block', ov: { insertType: 'stop-block', length: 45, stopHeight: 16 } },
        {
          label: 'hold-down',
          ov: { insertType: 'hold-down', length: 100, fastenerSize: '1/4-20' },
        },
        { label: 'end-cap', ov: { insertType: 'end-cap', length: 22, nutPocket: false } },
        {
          label: 'connector',
          ov: { insertType: 'connector', length: 64, holeSpacing: 32, endHoleOffset: 16 },
        },
        {
          label: 'miter-bar',
          ov: {
            insertType: 'miter-bar',
            profilePreset: 'miter-34',
            length: 150,
            holeSpacing: 55,
            endHoleOffset: 20,
          },
        },
      ] as const;

      for (const tc of cases) {
        const doc = createDocument({ name: `OcctInsert_${tc.label}` });
        const store = createDocumentStore(doc);
        const vals = resolveDefinitionValues(T_TRACK_INSERT_DEFINITION, tc.ov);
        const built = buildParametricPlan(T_TRACK_INSERT_DEFINITION, vals, {
          componentId: doc.activeComponentId,
        });
        expect(built.valid, `${tc.label}: ${built.errors.join('; ')}`).toBe(true);
        if (!built.input) continue;

        store.dispatch(applyParametricObjectCommand(built.input));
        const nextDoc = store.getDocument();
        const comp = getComponentNode(nextDoc, nextDoc.activeComponentId);
        const input = prepareKernelInput(nextDoc, comp?.features ?? [], null);

        const t0 = performance.now();
        const res = runRebuild(session, {
          features: input.features,
          profiles: input.profiles,
          planes: input.planes,
          axes: input.axes,
          points: input.points,
        });
        const rebuildMs = performance.now() - t0;
        expect(res.status, `${tc.label}: ${res.error?.message ?? ''}`).toBe('ok');
        expect(res.shapes, tc.label).toHaveLength(1);
        const shape = res.shapes[0];
        expect(shape?.volumeMm3 ?? 0, tc.label).toBeGreaterThan(1_000);
        if (!shape?.handleId) continue;

        if ('expectedYWidth' in tc) {
          const ySpan = shape.boundingBoxMm.max.y - shape.boundingBoxMm.min.y;
          expect(ySpan, tc.label).toBeCloseTo(tc.expectedYWidth, 1);
        }

        const mesh = tessellateStoredShape(session, shape.handleId, 'standard');
        expect(countOpenBoundaryEdges(mesh.positionsMm, mesh.indices), tc.label).toBe(0);

        if (tc.label === 'insert-plate-80-m6') {
          const laid = layFlatForPrint([
            { mesh: meshFromTessellation(mesh.positionsMm, mesh.indices) },
          ]);
          const tris = laid.meshes[0]?.triangleCount ?? 0;
          expect(tris).toBeGreaterThan(100);
          const stlBytes = writeBinaryStl(laid.meshes, 't-track-insert-plate');
          expect(parseStl(stlBytes).triangleCount).toBe(tris);
          expect(
            parseThreeMf(writeThreeMf(laid.meshes, 't-track-insert-plate')).triangleCount,
          ).toBe(tris);
          console.info(
            `[tTrackInsertOcct ${tc.label}] rebuildMs=${rebuildMs.toFixed(1)} tris=${String(tris)} stlBytes=${String(stlBytes.byteLength)}`,
          );
        } else {
          console.info(
            `[tTrackInsertOcct ${tc.label}] rebuildMs=${rebuildMs.toFixed(1)} vol=${shape.volumeMm3.toFixed(0)}`,
          );
        }
      }
    } finally {
      disposeSolidSession(session);
    }
  }, 120_000);
});
