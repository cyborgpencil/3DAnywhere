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
import { measureVolume, setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import { describe, expect, it } from 'vitest';
import {
  GEAR_DEFINITION,
  WORM_GEAR_DEFAULTS,
  buildParametricPlan,
  resolveDefinitionValues,
} from '../../../features/param-addon/src/index';
import { tessellateStoredShape } from '../../../kernel/src/occt-worker/solidIo';
import { runRebuild } from '../../../kernel/src/occt-worker/solidRebuild';
import {
  createSolidSession,
  disposeSolidSession,
  requireShape,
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

function zSpan(positions: Float32Array): number {
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 2; i < positions.length; i += 3) {
    const z = positions[i] ?? 0;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return maxZ - minZ;
}

function measureWormBandMaxRadius(
  positions: Float32Array,
  cy: number,
  zMid: number,
  minAbsX: number,
  maxAbsX: number,
): number {
  let maxR = 0;
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const ax = Math.abs(positions[i] ?? 0);
    if (ax < minAbsX || ax > maxAbsX) continue;
    const r = Math.hypot((positions[i + 1] ?? 0) - cy, (positions[i + 2] ?? 0) - zMid);
    if (r > maxR) maxR = r;
  }
  return maxR;
}

describe('Parametric Double-Enveloping Globoid Worm real-OCCT watertight solids & exports', () => {
  it('builds watertight zero-overlap double-enveloping globoid worm & wheel pairs and exports clean STL/3MF', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
    const session = createSolidSession();

    try {
      const cases = [
        {
          label: 'double-enveloping-default-30-1',
          ov: {
            gearType: 'worm',
            ...WORM_GEAR_DEFAULTS,
            wormType: 'double-enveloping',
          },
          expectedBodies: 2,
        },
        {
          label: 'double-enveloping-override-left-56deg',
          ov: {
            gearType: 'worm',
            ...WORM_GEAR_DEFAULTS,
            wormType: 'double-enveloping',
            wormHand: 'left',
            wormWrapAngleDeg: 56,
            wormThroatOverride: true,
            wormThroatDia: 16,
          },
          expectedBodies: 2,
        },
        {
          label: 'double-enveloping-print-in-place-frame',
          ov: {
            gearType: 'worm',
            ...WORM_GEAR_DEFAULTS,
            wormType: 'double-enveloping',
            wormBuildLayout: 'print-in-place',
          },
          expectedBodies: 3,
        },
      ] as const;

      for (const tc of cases) {
        const doc = createDocument({ name: `OcctWormDE_${tc.label}` });
        const store = createDocumentStore(doc);
        const vals = resolveDefinitionValues(GEAR_DEFINITION, tc.ov);
        const built = buildParametricPlan(GEAR_DEFINITION, vals, {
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
        expect(res.shapes, tc.label).toHaveLength(tc.expectedBodies);

        let totalTris = 0;
        const laidInputs: ReturnType<typeof meshFromTessellation>[] = [];
        let wormMeshData: ReturnType<typeof tessellateStoredShape> | null = null;
        for (const [idx, shape] of res.shapes.entries()) {
          expect(shape.volumeMm3, `${tc.label}:${shape.featureId ?? ''}`).toBeGreaterThan(50);
          const mesh = tessellateStoredShape(session, shape.handleId, 'standard');
          if (idx === 1) wormMeshData = mesh;
          expect(
            countOpenBoundaryEdges(mesh.positionsMm, mesh.indices),
            `${tc.label} body[${String(idx)}]`,
          ).toBe(0);
          const m = meshFromTessellation(mesh.positionsMm, mesh.indices);
          totalTris += m.triangleCount;
          laidInputs.push(m);
        }

        for (let i = 0; i < res.shapes.length; i += 1) {
          const sa = res.shapes[i];
          if (!sa) continue;
          const shapeA = requireShape(session, sa.handleId, 'de-overlap-a');
          for (let j = i + 1; j < res.shapes.length; j += 1) {
            const sb = res.shapes[j];
            if (!sb) continue;
            const shapeB = requireShape(session, sb.handleId, 'de-overlap-b');
            const inter = shapeA.clone().intersect(shapeB);
            const overlapVol = measureVolume(inter);
            inter.delete();
            expect(
              overlapVol,
              `${tc.label} bodies ${String(i)} vs ${String(j)} overlap`,
            ).toBeLessThan(1e-3);
          }
        }

        if (tc.label === 'double-enveloping-default-30-1' && wormMeshData) {
          const [wheelShape, wormShape] = res.shapes;
          if (!wheelShape || !wormShape) throw new Error('Expected wheel and globoid worm shapes');
          const faceW = wheelShape.boundingBoxMm.max.z - wheelShape.boundingBoxMm.min.z;
          const zMid = (wheelShape.boundingBoxMm.min.z + wheelShape.boundingBoxMm.max.z) * 0.5;
          const cy = (wormShape.boundingBoxMm.min.y + wormShape.boundingBoxMm.max.y) * 0.5;
          const wormLen = wormShape.boundingBoxMm.max.x - wormShape.boundingBoxMm.min.x;
          expect(wormLen).toBeCloseTo(18.3, 1);

          const midMaxR = measureWormBandMaxRadius(wormMeshData.positionsMm, cy, zMid, 0, 1.2);
          const endMaxR = measureWormBandMaxRadius(wormMeshData.positionsMm, cy, zMid, 7.2, 9.2);
          expect(midMaxR).toBeCloseTo(9.2, 0);
          expect(endMaxR).toBeGreaterThan(midMaxR + 1.2);

          const [wheelMeshInput, wormMeshInput] = laidInputs;
          if (!wheelMeshInput || !wormMeshInput) throw new Error('Expected wheel and worm meshes');
          const laid = layFlatForPrint([
            { mesh: wheelMeshInput, name: 'Throated Worm Wheel' },
            { mesh: wormMeshInput, name: 'Globoid Worm' },
          ]);
          const [wheelLaidMesh, wormLaidMesh] = laid.meshes;
          if (!wheelLaidMesh || !wormLaidMesh) throw new Error('Expected laid out meshes');
          expect(zSpan(wheelLaidMesh.positionsMm)).toBeCloseTo(faceW, 1);
          expect(zSpan(wormLaidMesh.positionsMm)).toBeCloseTo(wormLen, 1);

          const stlBytes = writeBinaryStl(laid.meshes, 'worm-double-env-30-1');
          expect(parseStl(stlBytes).triangleCount).toBe(totalTris);
          expect(
            parseThreeMf(writeThreeMf(laid.meshes, 'worm-double-env-30-1')).triangleCount,
          ).toBe(totalTris);
          console.info(
            `[wormGearOcct ${tc.label}] rebuildMs=${rebuildMs.toFixed(1)} bodies=${String(res.shapes.length)} tris=${String(totalTris)} len=${wormLen.toFixed(2)} midR=${midMaxR.toFixed(2)} endR=${endMaxR.toFixed(2)} stlBytes=${String(stlBytes.byteLength)}`,
          );
        } else {
          console.info(
            `[wormGearOcct ${tc.label}] rebuildMs=${rebuildMs.toFixed(1)} bodies=${String(res.shapes.length)} tris=${String(totalTris)}`,
          );
        }
      }
    } finally {
      disposeSolidSession(session);
    }
  }, 240_000);
});
