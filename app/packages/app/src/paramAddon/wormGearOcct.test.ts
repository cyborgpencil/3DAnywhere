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

function measureBandMaxRadius(positions: Float32Array, zMin: number, zMax: number): number {
  let maxR = 0;
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const z = positions[i + 2] ?? 0;
    if (z < zMin || z > zMax) continue;
    const x = positions[i] ?? 0;
    const y = positions[i + 1] ?? 0;
    const r = Math.hypot(x, y);
    if (r > maxR) maxR = r;
  }
  return maxR;
}

describe('Parametric Cylindrical Worm & Wheel real-OCCT watertight solids & exports', () => {
  it('builds watertight zero-overlap cylindrical worm & wheel pairs (separate & print-in-place) and exports clean STL/3MF', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    try {
      const cases = [
        {
          label: 'default-cylindrical-30-1',
          ov: { gearType: 'worm', ...WORM_GEAR_DEFAULTS },
          expectedBodies: 2,
        },
        {
          label: 'left-hand-2start-keyway-hex-hubs',
          ov: {
            gearType: 'worm',
            ...WORM_GEAR_DEFAULTS,
            wormStarts: 2,
            wormWheelTeeth: 24,
            wormHand: 'left',
            wormBoreType: 'keyway',
            wormBoreDia: 6,
            wheelBoreType: 'hex',
            wheelBoreDia: 8,
            wormHubEnabled: true,
            wormHubDia: 10,
            wormHubLength: 5,
            wheelHubEnabled: true,
            wheelHubDia: 16,
            wheelHubLength: 5,
          },
          expectedBodies: 2,
        },
        {
          label: 'print-in-place-frame-30-1',
          ov: {
            gearType: 'worm',
            ...WORM_GEAR_DEFAULTS,
            wormBuildLayout: 'print-in-place',
          },
          expectedBodies: 3,
        },
      ] as const;

      for (const tc of cases) {
        const doc = createDocument({ name: `OcctWorm_${tc.label}` });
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
        for (const shape of res.shapes) {
          expect(shape.volumeMm3, `${tc.label}:${shape.featureId ?? ''}`).toBeGreaterThan(50);
          const mesh = tessellateStoredShape(session, shape.handleId, 'standard');
          expect(
            countOpenBoundaryEdges(mesh.positionsMm, mesh.indices),
            `${tc.label} body[${String(res.shapes.indexOf(shape))}]`,
          ).toBe(0);
          const m = meshFromTessellation(mesh.positionsMm, mesh.indices);
          totalTris += m.triangleCount;
          laidInputs.push(m);
        }

        // Verify zero pairwise overlap across all generated bodies (worm, wheel, optional frame).
        for (let i = 0; i < res.shapes.length; i += 1) {
          const sa = res.shapes[i];
          if (!sa) continue;
          const shapeA = requireShape(session, sa.handleId, 'worm-overlap-a');
          for (let j = i + 1; j < res.shapes.length; j += 1) {
            const sb = res.shapes[j];
            if (!sb) continue;
            const shapeB = requireShape(session, sb.handleId, 'worm-overlap-b');
            const inter = shapeA.clone().intersect(shapeB);
            const overlapVol = measureVolume(inter);
            inter.delete();
            expect(
              overlapVol,
              `${tc.label} bodies ${String(i)} vs ${String(j)} overlap`,
            ).toBeLessThan(1e-3);
          }
        }

        if (tc.label === 'default-cylindrical-30-1') {
          const [wheelShape, wormShape] = res.shapes;
          if (!wheelShape || !wormShape) throw new Error('Expected wheel and worm shapes');
          const wheelBox = wheelShape.boundingBoxMm;
          const wormBox = wormShape.boundingBoxMm;
          const spanX = wheelBox.max.x - wheelBox.min.x;
          const spanY = wheelBox.max.y - wheelBox.min.y;
          expect(spanX).toBeGreaterThan(47.7);
          expect(spanX).toBeLessThanOrEqual(48.05);
          expect(spanY).toBeGreaterThan(47.7);
          expect(spanY).toBeLessThanOrEqual(48.05);
          expect(wheelBox.max.z - wheelBox.min.z).toBeCloseTo(10.0, 1);
          const wormCenterY = (wormBox.min.y + wormBox.max.y) * 0.5;
          expect(wormCenterY).toBeCloseTo(30.2, 1);
          expect(wormBox.max.x - wormBox.min.x).toBeCloseTo(24.0, 1);
          expect(wormBox.max.y - wormBox.min.y).toBeCloseTo(18.0, 1);

          const [wheelMeshInput, wormMeshInput] = laidInputs;
          if (!wheelMeshInput || !wormMeshInput) throw new Error('Expected wheel and worm meshes');
          const laid = layFlatForPrint([
            { mesh: wheelMeshInput, name: 'Worm Wheel' },
            { mesh: wormMeshInput, name: 'Cylindrical Worm' },
          ]);
          const [wheelLaidMesh, wormLaidMesh] = laid.meshes;
          if (!wheelLaidMesh || !wormLaidMesh)
            throw new Error('Expected laid out worm gear meshes');
          const wheelLaidZ = zSpan(wheelLaidMesh.positionsMm);
          const wormLaidZ = zSpan(wormLaidMesh.positionsMm);
          expect(wheelLaidZ).toBeCloseTo(10.0, 1);
          expect(wormLaidZ).toBeCloseTo(24.0, 1);

          const stlBytes = writeBinaryStl(laid.meshes, 'worm-gear-30-1');
          const parsedStl = parseStl(stlBytes);
          const parsed3mf = parseThreeMf(writeThreeMf(laid.meshes, 'worm-gear-30-1'));
          expect(parsedStl.triangleCount).toBe(totalTris);
          expect(parsed3mf.triangleCount).toBe(totalTris);
          console.info(
            `[wormGearOcct ${tc.label}] rebuildMs=${rebuildMs.toFixed(1)} bodies=${String(res.shapes.length)} tris=${String(totalTris)} stlBytes=${String(stlBytes.byteLength)} wheelZ=${wheelLaidZ.toFixed(1)} wormZ=${wormLaidZ.toFixed(1)}`,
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

  it('builds watertight zero-overlap single-enveloping throated wheel pairs and exports clean STL/3MF', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    try {
      const cases = [
        {
          label: 'single-enveloping-default-30-1',
          ov: {
            gearType: 'worm',
            ...WORM_GEAR_DEFAULTS,
            wormType: 'single-enveloping',
          },
          expectedBodies: 2,
        },
        {
          label: 'single-enveloping-override-left-90deg',
          ov: {
            gearType: 'worm',
            ...WORM_GEAR_DEFAULTS,
            wormType: 'single-enveloping',
            wormHand: 'left',
            wheelWrapAngleDeg: 90,
            wheelThroatOverride: true,
            wheelThroatDia: 48.2,
            wheelThroatRadius: 6.2,
            wheelOutsideDia: 50.0,
          },
          expectedBodies: 2,
        },
        {
          label: 'single-enveloping-print-in-place-frame',
          ov: {
            gearType: 'worm',
            ...WORM_GEAR_DEFAULTS,
            wormType: 'single-enveloping',
            wormBuildLayout: 'print-in-place',
          },
          expectedBodies: 3,
        },
      ] as const;

      for (const tc of cases) {
        const doc = createDocument({ name: `OcctWormSE_${tc.label}` });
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
        let wheelMeshData: ReturnType<typeof tessellateStoredShape> | null = null;
        for (const [idx, shape] of res.shapes.entries()) {
          expect(shape.volumeMm3, `${tc.label}:${shape.featureId ?? ''}`).toBeGreaterThan(50);
          const mesh = tessellateStoredShape(session, shape.handleId, 'standard');
          if (idx === 0) wheelMeshData = mesh;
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
          const shapeA = requireShape(session, sa.handleId, 'se-overlap-a');
          for (let j = i + 1; j < res.shapes.length; j += 1) {
            const sb = res.shapes[j];
            if (!sb) continue;
            const shapeB = requireShape(session, sb.handleId, 'se-overlap-b');
            const inter = shapeA.clone().intersect(shapeB);
            const overlapVol = measureVolume(inter);
            inter.delete();
            expect(
              overlapVol,
              `${tc.label} bodies ${String(i)} vs ${String(j)} overlap`,
            ).toBeLessThan(1e-3);
          }
        }

        if (tc.label === 'single-enveloping-default-30-1' && wheelMeshData) {
          const [wheelShape] = res.shapes;
          if (!wheelShape) throw new Error('Expected throated wheel shape');
          const faceW = wheelShape.boundingBoxMm.max.z - wheelShape.boundingBoxMm.min.z;
          const zMid = (wheelShape.boundingBoxMm.min.z + wheelShape.boundingBoxMm.max.z) * 0.5;
          const midMaxR = measureBandMaxRadius(wheelMeshData.positionsMm, zMid - 0.6, zMid + 0.6);
          const rimMaxR = measureBandMaxRadius(wheelMeshData.positionsMm, 0.25, 1.4);
          expect(midMaxR).toBeCloseTo(24.0, 1);
          expect(rimMaxR).toBeGreaterThan(midMaxR + 0.35);

          const [wheelMeshInput, wormMeshInput] = laidInputs;
          if (!wheelMeshInput || !wormMeshInput) throw new Error('Expected wheel and worm meshes');
          const laid = layFlatForPrint([
            { mesh: wheelMeshInput, name: 'Throated Worm Wheel' },
            { mesh: wormMeshInput, name: 'Cylindrical Worm' },
          ]);
          const [wheelLaidMesh, wormLaidMesh] = laid.meshes;
          if (!wheelLaidMesh || !wormLaidMesh) throw new Error('Expected laid out meshes');
          expect(zSpan(wheelLaidMesh.positionsMm)).toBeCloseTo(faceW, 1);
          expect(zSpan(wormLaidMesh.positionsMm)).toBeCloseTo(24.0, 1);

          const stlBytes = writeBinaryStl(laid.meshes, 'worm-single-env-30-1');
          expect(parseStl(stlBytes).triangleCount).toBe(totalTris);
          expect(
            parseThreeMf(writeThreeMf(laid.meshes, 'worm-single-env-30-1')).triangleCount,
          ).toBe(totalTris);
          console.info(
            `[wormGearOcct ${tc.label}] rebuildMs=${rebuildMs.toFixed(1)} bodies=${String(res.shapes.length)} tris=${String(totalTris)} midR=${midMaxR.toFixed(2)} rimR=${rimMaxR.toFixed(2)} stlBytes=${String(stlBytes.byteLength)}`,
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
