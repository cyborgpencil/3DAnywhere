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
  BEARING_DEFINITION,
  BEARING_SIZE_IDS,
  BEARING_SIZE_PRESETS,
  bearingPresetValues,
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

describe('Parametric 608 Bearing real-OCCT watertight bodies, zero-overlap & exports', () => {
  it('builds 9 separate watertight bodies with 0 overlap and exports clean STL/3MF, plus shields/cage/engrave variants', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    try {
      const cases = [
        { label: 'pip-608-default', ov: {}, expectedBodies: 9 },
        { label: 'pip-608-engrave', ov: { engraveGap: true, easeGap: 0.3 }, expectedBodies: 9 },
        { label: 'pip-608-shields', ov: { shields: true }, expectedBodies: 11 },
        { label: 'pip-608-cage', ov: { cage: true }, expectedBodies: 10 },
        {
          label: 'replica-608-zz-cage',
          ov: { mode: 'replica', shields: true, cage: true },
          expectedBodies: 12,
        },
      ] as const;

      let defaultOuterVol = 0;

      for (const tc of cases) {
        const doc = createDocument({ name: `OcctBearing_${tc.label}` });
        const store = createDocumentStore(doc);
        const vals = resolveDefinitionValues(BEARING_DEFINITION, tc.ov);
        const built = buildParametricPlan(BEARING_DEFINITION, vals, {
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

        let minZ = Infinity;
        let maxZ = -Infinity;
        let maxOuterSpan = 0;
        let totalTris = 0;
        const laidInputs: ReturnType<typeof meshFromTessellation>[] = [];
        for (const shape of res.shapes) {
          expect(shape.volumeMm3, `${tc.label}:${shape.featureId ?? ''}`).toBeGreaterThan(5);
          minZ = Math.min(minZ, shape.boundingBoxMm.min.z);
          maxZ = Math.max(maxZ, shape.boundingBoxMm.max.z);
          maxOuterSpan = Math.max(
            maxOuterSpan,
            shape.boundingBoxMm.max.x - shape.boundingBoxMm.min.x,
            shape.boundingBoxMm.max.y - shape.boundingBoxMm.min.y,
          );
          const mesh = tessellateStoredShape(session, shape.handleId, 'standard');
          expect(
            countOpenBoundaryEdges(mesh.positionsMm, mesh.indices),
            `${tc.label} body[${String(res.shapes.indexOf(shape))}] ${shape.featureId ?? shape.handleId}`,
          ).toBe(0);
          const m = meshFromTessellation(mesh.positionsMm, mesh.indices);
          totalTris += m.triangleCount;
          laidInputs.push(m);
        }

        expect(minZ, `${tc.label} sits on z=0`).toBeCloseTo(0, 1);
        expect(maxZ, `${tc.label} width=7`).toBeCloseTo(7, 1);
        expect(maxOuterSpan, `${tc.label} OD=22`).toBeCloseTo(22, 1);

        // Verify zero pairwise overlap across all generated bodies (rings, balls, shields, cage).
        for (let i = 0; i < res.shapes.length; i += 1) {
          const sa = res.shapes[i];
          if (!sa) continue;
          const shapeA = requireShape(session, sa.handleId, 'overlap-a');
          for (let j = i + 1; j < res.shapes.length; j += 1) {
            const sb = res.shapes[j];
            if (!sb) continue;
            const ba = sa.boundingBoxMm;
            const bb = sb.boundingBoxMm;
            const boxDisjoint =
              ba.max.x < bb.min.x - 1e-3 ||
              bb.max.x < ba.min.x - 1e-3 ||
              ba.max.y < bb.min.y - 1e-3 ||
              bb.max.y < ba.min.y - 1e-3 ||
              ba.max.z < bb.min.z - 1e-3 ||
              bb.max.z < ba.min.z - 1e-3;
            if (boxDisjoint) continue;
            const shapeB = requireShape(session, sb.handleId, 'overlap-b');
            const inter = shapeA.clone().intersect(shapeB);
            const overlapVol = measureVolume(inter);
            inter.delete();
            expect(
              overlapVol,
              `${tc.label} bodies ${sa.featureId ?? String(i)} vs ${sb.featureId ?? String(j)} overlap`,
            ).toBeLessThan(1e-3);
          }
        }

        if (tc.label === 'pip-608-default') {
          defaultOuterVol = res.shapes[1]?.volumeMm3 ?? 0;
          const laid = layFlatForPrint(laidInputs.map((mesh) => ({ mesh })));
          const stlBytes = writeBinaryStl(laid.meshes, 'bearing-608-pip');
          const parsedStl = parseStl(stlBytes);
          const parsed3mf = parseThreeMf(writeThreeMf(laid.meshes, 'bearing-608-pip'));
          expect(parsedStl.triangleCount).toBe(totalTris);
          expect(parsed3mf.triangleCount).toBe(totalTris);
          console.info(
            `[bearingOcct ${tc.label}] rebuildMs=${rebuildMs.toFixed(1)} bodies=${String(res.shapes.length)} tris=${String(totalTris)} stlBytes=${String(stlBytes.byteLength)}`,
          );
        } else {
          if (tc.label === 'pip-608-engrave') {
            expect(res.shapes[1]?.volumeMm3 ?? defaultOuterVol).toBeLessThan(defaultOuterVol - 0.3);
          }
          console.info(
            `[bearingOcct ${tc.label}] rebuildMs=${rebuildMs.toFixed(1)} bodies=${String(res.shapes.length)} tris=${String(totalTris)}`,
          );
        }
      }
    } finally {
      disposeSolidSession(session);
    }
  }, 180_000);

  it('builds all 10 metric presets (623..6201) plus custom size watertight with 0 overlap and clean export', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    try {
      const sizeCases = [
        ...BEARING_SIZE_IDS.filter((id) => id !== '608').map((id) => {
          const s = BEARING_SIZE_PRESETS[id];
          return {
            label: id,
            ov: { ...bearingPresetValues(id), mode: 'print-in-place', easeGap: 0.25 },
            expectedBodies: 2 + s.ballCount,
            width: s.width,
            outerDia: s.outerDia,
            exportCheck: id === '623' || id === '688' || id === '6201',
          };
        }),
        {
          label: 'custom-15x35x11',
          ov: {
            sizePreset: 'custom',
            mode: 'print-in-place',
            easeGap: 0.25,
            bore: 15,
            outerDia: 35,
            width: 11,
            ballCount: 9,
            ballDia: 5.5,
            pitchDia: 25,
            innerShoulderDia: 21.2,
            outerShoulderDia: 28.8,
            edgeChamfer: 0.3,
          },
          expectedBodies: 11,
          width: 11,
          outerDia: 35,
          exportCheck: true,
        },
      ] as const;

      for (const tc of sizeCases) {
        const doc = createDocument({ name: `OcctBearing_${tc.label}` });
        const store = createDocumentStore(doc);
        const vals = resolveDefinitionValues(BEARING_DEFINITION, tc.ov);
        const built = buildParametricPlan(BEARING_DEFINITION, vals, {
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

        let minZ = Infinity;
        let maxZ = -Infinity;
        let maxOuterSpan = 0;
        let totalTris = 0;
        const laidInputs: ReturnType<typeof meshFromTessellation>[] = [];
        for (const shape of res.shapes) {
          expect(shape.volumeMm3, `${tc.label}:${shape.featureId ?? ''}`).toBeGreaterThan(0.4);
          minZ = Math.min(minZ, shape.boundingBoxMm.min.z);
          maxZ = Math.max(maxZ, shape.boundingBoxMm.max.z);
          maxOuterSpan = Math.max(
            maxOuterSpan,
            shape.boundingBoxMm.max.x - shape.boundingBoxMm.min.x,
            shape.boundingBoxMm.max.y - shape.boundingBoxMm.min.y,
          );
          const mesh = tessellateStoredShape(session, shape.handleId, 'standard');
          expect(
            countOpenBoundaryEdges(mesh.positionsMm, mesh.indices),
            `${tc.label} body[${String(res.shapes.indexOf(shape))}]`,
          ).toBe(0);
          const m = meshFromTessellation(mesh.positionsMm, mesh.indices);
          totalTris += m.triangleCount;
          laidInputs.push(m);
        }

        expect(minZ, `${tc.label} sits on z=0`).toBeCloseTo(0, 1);
        expect(maxZ, `${tc.label} width=${String(tc.width)}`).toBeCloseTo(tc.width, 1);
        expect(maxOuterSpan, `${tc.label} OD=${String(tc.outerDia)}`).toBeCloseTo(tc.outerDia, 1);

        for (let i = 0; i < res.shapes.length; i += 1) {
          const sa = res.shapes[i];
          if (!sa) continue;
          const shapeA = requireShape(session, sa.handleId, 'overlap-a');
          for (let j = i + 1; j < res.shapes.length; j += 1) {
            const sb = res.shapes[j];
            if (!sb) continue;
            const ba = sa.boundingBoxMm;
            const bb = sb.boundingBoxMm;
            const disjoint =
              ba.max.x < bb.min.x - 1e-3 ||
              bb.max.x < ba.min.x - 1e-3 ||
              ba.max.y < bb.min.y - 1e-3 ||
              bb.max.y < ba.min.y - 1e-3 ||
              ba.max.z < bb.min.z - 1e-3 ||
              bb.max.z < ba.min.z - 1e-3;
            if (disjoint) continue;
            const shapeB = requireShape(session, sb.handleId, 'overlap-b');
            const inter = shapeA.clone().intersect(shapeB);
            const overlapVol = measureVolume(inter);
            inter.delete();
            expect(overlapVol, `${tc.label} bodies ${String(i)} vs ${String(j)}`).toBeLessThan(
              1e-3,
            );
          }
        }

        if (tc.exportCheck) {
          const laid = layFlatForPrint(laidInputs.map((mesh) => ({ mesh })));
          expect(parseStl(writeBinaryStl(laid.meshes, `bearing-${tc.label}`)).triangleCount).toBe(
            totalTris,
          );
          expect(parseThreeMf(writeThreeMf(laid.meshes, `bearing-${tc.label}`)).triangleCount).toBe(
            totalTris,
          );
        }
        console.info(
          `[bearingOcct preset=${tc.label}] rebuildMs=${rebuildMs.toFixed(1)} bodies=${String(res.shapes.length)} tris=${String(totalTris)}`,
        );
      }
    } finally {
      disposeSolidSession(session);
    }
  }, 240_000);
});
